package com.veilora.vpn

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.VpnService
import android.os.Build
import android.os.ParcelFileDescriptor
import android.util.Log
import androidx.core.app.NotificationCompat
import com.veilora.vpn.engine.ZenFilterEngine
import java.io.File
import java.util.concurrent.atomic.AtomicBoolean

class VeiloraVpnService : VpnService() {
  companion object {
    private const val TAG = "VeiloraVpnService"
    private const val CHANNEL_ID = "veilora_vpn_tunnel"
    private const val NOTIFICATION_ID = 4102

    const val ACTION_CONNECT = "com.veilora.vpn.ACTION_CONNECT"
    const val ACTION_DISCONNECT = "com.veilora.vpn.ACTION_DISCONNECT"
    const val ACTION_START_BLOCKER = "com.veilora.vpn.ACTION_START_BLOCKER"
    const val ACTION_STOP_BLOCKER = "com.veilora.vpn.ACTION_STOP_BLOCKER"

    const val EXTRA_SESSION_ID = "sessionId"
    const val EXTRA_CONFIG_TEXT = "configText"
    const val EXTRA_SERVER_ID = "serverId"
    const val EXTRA_SERVER_NAME = "serverName"
    const val EXTRA_COUNTRY_LONG = "countryLong"
    const val EXTRA_COUNTRY_SHORT = "countryShort"
    const val EXTRA_CUSTOM_DNS_ENABLED = "customDnsEnabled"
    const val EXTRA_CUSTOM_DNS_SERVER = "customDnsServer"
    const val EXTRA_AUTH_USERNAME = "authUsername"
    const val EXTRA_AUTH_PASSWORD = "authPassword"
  }

  private val running = AtomicBoolean(false)
  private var mgmtClient: OpenVpnManagementClient? = null
  private var ovpnProcess: Process? = null
  @Volatile private var activeSessionId: String? = null
  private var blockerPfd: ParcelFileDescriptor? = null
  private var blockerServer: LocalDnsVpnServer? = null

  override fun onCreate() {
    super.onCreate()
    ZenFilterEngine.instance.initialize(applicationContext)
    createNotificationChannel()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_DISCONNECT -> {
        stopTunnel(error = null)
        return START_NOT_STICKY
      }
      ACTION_START_BLOCKER -> {
        startBlockerTunnel()
        return START_NOT_STICKY
      }
      ACTION_STOP_BLOCKER -> {
        stopBlockerTunnel()
        return START_NOT_STICKY
      }
      ACTION_CONNECT -> {
        val configText = intent.getStringExtra(EXTRA_CONFIG_TEXT)
        val sessionId = intent.getStringExtra(EXTRA_SESSION_ID)
        if (configText.isNullOrBlank() || sessionId == null) {
          VpnStateStore.update {
            VpnStateSnapshot(
              status = TunnelStatus.DISCONNECTED,
              stage = "error",
              error = "Missing sanitized OpenVPN configuration.",
            )
          }
          stopSelf()
          return START_NOT_STICKY
        }

        val serverId = intent.getStringExtra(EXTRA_SERVER_ID)
        val serverName = intent.getStringExtra(EXTRA_SERVER_NAME) ?: "Veilora Server"
        val countryLong = intent.getStringExtra(EXTRA_COUNTRY_LONG) ?: "VPN"
        val countryShort = intent.getStringExtra(EXTRA_COUNTRY_SHORT)
        val customDnsEnabled = intent.getBooleanExtra(EXTRA_CUSTOM_DNS_ENABLED, false)
        val customDnsServer = intent.getStringExtra(EXTRA_CUSTOM_DNS_SERVER)
        val authUsername = intent.getStringExtra(EXTRA_AUTH_USERNAME)?.ifBlank { "vpn" } ?: "vpn"
        val authPassword = intent.getStringExtra(EXTRA_AUTH_PASSWORD)?.ifBlank { "vpn" } ?: "vpn"

        startForegroundWithState("Connecting to $countryLong...")
        startTunnel(
          configText = configText,
          sessionId = sessionId,
          startId = startId,
          serverId = serverId,
          serverName = serverName,
          countryLong = countryLong,
          countryShort = countryShort,
          customDnsEnabled = customDnsEnabled,
          customDnsServer = customDnsServer,
          authUsername = authUsername,
          authPassword = authPassword,
        )
        return START_NOT_STICKY
      }
      else -> return START_NOT_STICKY
    }
  }

  override fun onRevoke() {
    Log.i(TAG, "VPN permission revoked by system or another VPN app.")
    stopTunnel(error = "VPN permission was revoked.")
    stopBlockerTunnel()
    super.onRevoke()
  }

  override fun onDestroy() {
    val wasRunning = running.get()
    stopTunnelInternal()
    if (wasRunning) {
      VpnStateStore.update {
        VpnStateSnapshot(status = TunnelStatus.DISCONNECTED, stage = "error", error = "Android stopped the VPN service.")
      }
    }
    stopBlockerTunnel(stopService = false)
    super.onDestroy()
  }

  private fun startBlockerTunnel() {
    // If full OpenVPN tunnel is active, stop it cleanly first
    if (running.get()) {
      stopTunnelInternal()
      VpnStateStore.update { prev ->
        prev.copy(
          status = TunnelStatus.DISCONNECTED,
          stage = "idle",
          localIp = null,
          dnsServers = emptyList(),
          connectedAt = null,
        )
      }
    }

    // Stop any existing blocker session
    blockerServer?.stop()
    blockerServer = null
    try {
      blockerPfd?.close()
    } catch (_: Exception) {}
    blockerPfd = null

    try {
      val builder = Builder()
        .setSession("Veilora Ad Blocker")
        .setMtu(1500)
        .addAddress("10.222.0.1", 30)
        .addDnsServer("10.222.0.2")
        .addRoute("10.222.0.2", 32)
        .setBlocking(true)

      val pfd = builder.establish()
      if (pfd == null) {
        Log.e(TAG, "Failed to establish blocker TUN interface.")
        VpnStateStore.update { prev ->
          prev.copy(isBlockerActive = false)
        }
        stopForegroundCompat()
        stopSelf()
        return
      }

      blockerPfd = pfd
      val server = LocalDnsVpnServer(
        service = this,
        tunPfd = pfd,
        upstreamDnsIps = listOf("1.1.1.1", "8.8.8.8", "1.0.0.1", "8.8.4.4", "94.140.14.14"),
        onBlockStats = { adsBlocked, queriesTotal, lastBlocked, lastCat ->
          val stats = ZenFilterEngine.instance.getStats()
          VpnStateStore.update { prev ->
            prev.copy(
              adsBlockedCount = stats.adsBlocked,
              trackersBlockedCount = stats.trackersBlocked,
              malwareBlockedCount = stats.malwareBlocked,
              queriesTotalCount = queriesTotal,
              lastBlockedDomain = lastBlocked,
              lastBlockedCategory = lastCat,
              activeRulesCount = stats.activeRuleCount,
            )
          }
        },
      )
      blockerServer = server
      server.start()

      VpnStateStore.update { prev ->
        prev.copy(isBlockerActive = true)
      }
      startForegroundWithState("Veilora Ad Blocker: Protected")
    } catch (e: Exception) {
      Log.e(TAG, "Failed to start blocker tunnel: ${e.message}", e)
      stopBlockerTunnel()
    }
  }

  private fun stopBlockerTunnel(stopService: Boolean = true) {
    blockerServer?.stop()
    blockerServer = null
    try {
      blockerPfd?.close()
    } catch (_: Exception) {}
    blockerPfd = null

    VpnStateStore.update { prev ->
      prev.copy(isBlockerActive = false)
    }

    if (stopService && !running.get()) {
      stopForegroundCompat()
      stopSelf()
    }
  }

  private fun startTunnel(
    configText: String,
    sessionId: String,
    startId: Int,
    serverId: String?,
    serverName: String,
    countryLong: String,
    countryShort: String?,
    customDnsEnabled: Boolean,
    customDnsServer: String?,
    authUsername: String = "vpn",
    authPassword: String = "vpn",
  ) {
    stopBlockerTunnel(stopService = false)
    stopTunnelInternal()
    activeSessionId = sessionId
    running.set(true)

    VpnStateStore.update {
      VpnStateSnapshot(
        status = TunnelStatus.CONNECTING,
        stage = "Starting OpenVPN engine",
        error = null,
        serverId = serverId,
        serverName = serverName,
        countryLong = countryLong,
        countryShort = countryShort,
      )
    }

    Thread({
      val configFile = File(cacheDir, "ovpn-$sessionId.ovpn")
      val socketFile = File(cacheDir, "ovpn-$sessionId.sock")
      try {
        configFile.writeText(configText, Charsets.UTF_8)

        val nativeDir = applicationInfo.nativeLibraryDir
        val ovpnExec = File(nativeDir, "libovpnexec.so")
        if (!ovpnExec.isFile) {
          throw IllegalStateException("Bundled OpenVPN binary not found in $nativeDir.")
        }

        val client = OpenVpnManagementClient(
          service = this,
          socketFile = socketFile,
          customDnsEnabled = customDnsEnabled,
          customDnsServer = customDnsServer,
          authUsername = authUsername,
          authPassword = authPassword,
          onConnected = onConnected@{ localIp, dnsList ->
            if (activeSessionId != sessionId) return@onConnected
            VpnStateStore.update { prev ->
              prev.copy(
                status = TunnelStatus.CONNECTED,
                stage = "Connected",
                error = null,
                localIp = localIp,
                dnsServers = dnsList,
                connectedAt = prev.connectedAt ?: System.currentTimeMillis(),
              )
            }
            updateNotification("Connected to $countryLong")
          },
          onStage = onStage@{ stage ->
            if (activeSessionId != sessionId) return@onStage
            VpnStateStore.update { prev ->
              if (prev.status == TunnelStatus.CONNECTED) prev else prev.copy(
                status = TunnelStatus.CONNECTING,
                stage = stage,
              )
            }
            updateNotification("$stage ($countryLong)...")
          },
          onByteCount = onByteCount@{ inBytes, outBytes ->
            if (activeSessionId != sessionId) return@onByteCount
            VpnStateStore.update { prev ->
              prev.copy(bytesIn = inBytes, bytesOut = outBytes)
            }
          },
          onFailureOrExit = { reason -> finishSession(sessionId, startId, reason) },
        )

        if (!client.bind()) {
          throw IllegalStateException("Failed to open OpenVPN management socket.")
        }
        synchronized(this) {
          if (activeSessionId != sessionId) {
            client.close()
            return@Thread
          }
          mgmtClient = client
        }

        val pb = ProcessBuilder(ovpnExec.absolutePath, "--config", configFile.absolutePath)
        pb.directory(cacheDir)
        val existingLd = pb.environment()["LD_LIBRARY_PATH"]
        pb.environment()["LD_LIBRARY_PATH"] = if (existingLd.isNullOrBlank()) nativeDir else "$nativeDir:$existingLd"
        pb.redirectErrorStream(true)

        val proc = pb.start()
        synchronized(this) {
          if (activeSessionId != sessionId) {
            proc.destroy()
            client.close()
            return@Thread
          }
          ovpnProcess = proc
        }

        // Drain stdout/stderr so child process never blocks on pipe buffer.
        Thread({
          try {
            proc.inputStream.bufferedReader().useLines { lines ->
              lines.forEach { line ->
                Log.d(TAG, "ovpn: $line")
              }
            }
          } catch (_: Exception) {}
        }, "veilora-ovpn-log").start()

        client.runLoop()
        proc.waitFor()
      } catch (e: Exception) {
        Log.e(TAG, "Tunnel error: ${e.message}", e)
        finishSession(sessionId, startId, e.message ?: "Failed to start OpenVPN.")
      } finally {
        configFile.delete()
        socketFile.delete()
      }
    }, "veilora-vpn-runner").start()
  }

  private fun finishSession(sessionId: String, startId: Int, reason: String?) {
    android.os.Handler(mainLooper).post {
      if (activeSessionId != sessionId) return@post
      stopTunnelInternal()
      VpnStateStore.update {
        VpnStateSnapshot(
          status = TunnelStatus.DISCONNECTED,
          stage = if (reason == null) "idle" else "error",
          error = reason,
        )
      }
      stopForegroundCompat()
      stopSelfResult(startId)
    }
  }

  private fun stopTunnel(error: String?) {
    stopTunnelInternal()
    VpnStateStore.update { prev ->
      prev.copy(
        status = TunnelStatus.DISCONNECTED,
        stage = if (error != null) "error" else "idle",
        error = error,
        localIp = null,
        dnsServers = emptyList(),
        bytesIn = 0L,
        bytesOut = 0L,
        connectedAt = null,
      )
    }
    stopForegroundCompat()
    stopSelf()
  }

  @Synchronized
  private fun stopTunnelInternal() {
    activeSessionId = null
    running.set(false)
    mgmtClient?.requestDisconnect()
    mgmtClient?.close()
    mgmtClient = null
    ovpnProcess?.let { proc ->
      proc.destroy()
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && proc.isAlive) {
        proc.destroyForcibly()
      }
    }
    ovpnProcess = null
  }

  private fun createNotificationChannel() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      val channel = NotificationChannel(
        CHANNEL_ID,
        "Veilora VPN Status",
        NotificationManager.IMPORTANCE_LOW,
      ).apply {
        description = "Shows active VPN connection status"
        setShowBadge(false)
      }
      nm.createNotificationChannel(channel)
    }
  }

  private fun buildNotification(text: String): Notification {
    val launchIntent = packageManager.getLaunchIntentForPackage(packageName)
    val contentPi = PendingIntent.getActivity(
      this,
      0,
      launchIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    val isVpnActive = running.get()
    val actionIntent = Intent(this, VeiloraVpnService::class.java).apply {
      action = if (isVpnActive) ACTION_DISCONNECT else ACTION_STOP_BLOCKER
    }
    val actionPi = PendingIntent.getService(
      this,
      1,
      actionIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
    val actionLabel = if (isVpnActive) "Disconnect" else "Pause Blocker"
    val title = if (isVpnActive) "Veilora VPN" else "Veilora Ad Blocker"

    return NotificationCompat.Builder(this, CHANNEL_ID)
      .setContentTitle(title)
      .setContentText(text)
      .setSmallIcon(applicationInfo.icon)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setContentIntent(contentPi)
      .addAction(0, actionLabel, actionPi)
      .build()
  }

  private fun startForegroundWithState(text: String) {
    val notification = buildNotification(text)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
      startForeground(
        NOTIFICATION_ID,
        notification,
        ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE,
      )
    } else {
      startForeground(NOTIFICATION_ID, notification)
    }
  }

  private fun updateNotification(text: String) {
    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    nm.notify(NOTIFICATION_ID, buildNotification(text))
  }

  private fun stopForegroundCompat() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
      stopForeground(STOP_FOREGROUND_REMOVE)
    } else {
      @Suppress("DEPRECATION")
      stopForeground(true)
    }
  }
}

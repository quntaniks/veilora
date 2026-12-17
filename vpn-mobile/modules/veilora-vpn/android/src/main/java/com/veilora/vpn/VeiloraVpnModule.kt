package com.veilora.vpn

import android.app.Activity
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.net.VpnService
import android.os.Build
import android.os.SystemClock
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.veilora.vpn.engine.ZenFilterEngine
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.net.ConnectException
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Socket
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import kotlin.math.max
import kotlin.math.min

class VeiloraVpnModule : Module() {
  companion object {
    private const val VPN_PERMISSION_REQUEST_CODE = 41001
  }

  private var pendingPreparePromise: Promise? = null
  private var stateUnsubscribe: (() -> Unit)? = null

  override fun definition() = ModuleDefinition {
    Name("VeiloraVpn")

    Events("onStateChange")

    OnCreate {
      appContext.reactContext?.let { ctx ->
        ZenFilterEngine.instance.initialize(ctx)
      }
    }

    OnStartObserving {
      stateUnsubscribe?.invoke()
      stateUnsubscribe = VpnStateStore.addListener { snapshot ->
        sendEvent("onStateChange", snapshot.toMap())
      }
    }

    OnStopObserving {
      stateUnsubscribe?.invoke()
      stateUnsubscribe = null
    }

    OnActivityResult { _, payload ->
      if (payload.requestCode == VPN_PERMISSION_REQUEST_CODE) {
        val promise = pendingPreparePromise
        pendingPreparePromise = null
        promise?.resolve(payload.resultCode == Activity.RESULT_OK)
      }
    }

    AsyncFunction("prepare") { promise: Promise ->
      val context = appContext.reactContext
      if (context == null) {
        promise.reject("ERR_NO_CONTEXT", "Android context is unavailable.", null)
        return@AsyncFunction
      }
      val prepareIntent = VpnService.prepare(context)
      if (prepareIntent == null) {
        promise.resolve(true)
        return@AsyncFunction
      }
      val activity = appContext.activityProvider?.currentActivity
      if (activity == null) {
        promise.reject("ERR_NO_ACTIVITY", "Cannot request VPN permission without an active UI.", null)
        return@AsyncFunction
      }
      if (pendingPreparePromise != null) {
        promise.reject("ERR_PERMISSION_IN_PROGRESS", "VPN permission prompt is already open.", null)
        return@AsyncFunction
      }
      pendingPreparePromise = promise
      activity.startActivityForResult(prepareIntent, VPN_PERMISSION_REQUEST_CODE)
    }

    AsyncFunction("connect") { options: Map<String, Any?>, promise: Promise ->
      val context = appContext.reactContext
      if (context == null) {
        promise.reject("ERR_NO_CONTEXT", "Android context is unavailable.", null)
        return@AsyncFunction
      }

      if (VpnService.prepare(context) != null) {
        promise.reject("ERR_VPN_PERMISSION", "Android VPN permission has not been granted.", null)
        return@AsyncFunction
      }

      val ovpnBase64 = options["ovpnBase64"] as? String ?: ""
      val protocolOverride = options["protocolOverride"] as? String
      val customDnsEnabled = options["customDnsEnabled"] as? Boolean ?: false
      val customDnsServer = (options["customDnsServer"] as? String)?.trim()
      val authUsername = (options["authUsername"] as? String)?.ifBlank { "vpn" } ?: "vpn"
      val authPassword = (options["authPassword"] as? String)?.ifBlank { "vpn" } ?: "vpn"

      if (customDnsEnabled && !isValidIpAddress(customDnsServer)) {
        promise.reject("ERR_INVALID_DNS", "Custom DNS must be a valid IPv4 or IPv6 address.", null)
        return@AsyncFunction
      }

      val sessionId = java.util.UUID.randomUUID().toString()
      val socketPath = File(context.cacheDir, "ovpn-$sessionId.sock").absolutePath
      val sanitized = try {
        OvpnProfileSanitizer.sanitizeBase64(ovpnBase64, socketPath, protocolOverride, options["useVpnGateAuth"] != false)
      } catch (e: IllegalArgumentException) {
        promise.reject("ERR_INVALID_PROFILE", e.message ?: "Unsupported OpenVPN profile.", e)
        return@AsyncFunction
      }

      val intent = Intent(context, VeiloraVpnService::class.java).apply {
        action = VeiloraVpnService.ACTION_CONNECT
        putExtra(VeiloraVpnService.EXTRA_CONFIG_TEXT, sanitized.configText)
        putExtra(VeiloraVpnService.EXTRA_SESSION_ID, sessionId)
        putExtra(VeiloraVpnService.EXTRA_SERVER_ID, options["serverId"] as? String)
        putExtra(VeiloraVpnService.EXTRA_SERVER_NAME, options["serverName"] as? String)
        putExtra(VeiloraVpnService.EXTRA_COUNTRY_LONG, options["countryLong"] as? String)
        putExtra(VeiloraVpnService.EXTRA_COUNTRY_SHORT, options["countryShort"] as? String)
        putExtra(VeiloraVpnService.EXTRA_CUSTOM_DNS_ENABLED, customDnsEnabled)
        putExtra(VeiloraVpnService.EXTRA_CUSTOM_DNS_SERVER, customDnsServer)
        putExtra(VeiloraVpnService.EXTRA_AUTH_USERNAME, authUsername)
        putExtra(VeiloraVpnService.EXTRA_AUTH_PASSWORD, authPassword)
      }
      ContextCompat.startForegroundService(context, intent)
      promise.resolve(null)
    }

    AsyncFunction("disconnect") { promise: Promise ->
      val context = appContext.reactContext
      if (context == null) {
        promise.reject("ERR_NO_CONTEXT", "Android context is unavailable.", null)
        return@AsyncFunction
      }
      val intent = Intent(context, VeiloraVpnService::class.java).apply {
        action = VeiloraVpnService.ACTION_DISCONNECT
      }
      context.startService(intent)
      promise.resolve(null)
    }

    AsyncFunction("openFilteredYoutube") {
      val activity = requireNotNull(appContext.activityProvider?.currentActivity)
      activity.startActivity(Intent(activity, FilteredYoutubeActivity::class.java))
      Unit
    }

    AsyncFunction("startBlocker") { promise: Promise ->
      val context = appContext.reactContext
      if (context == null) {
        promise.reject("ERR_NO_CONTEXT", "Android context is unavailable.", null)
        return@AsyncFunction
      }
      if (VpnService.prepare(context) != null) {
        promise.reject("ERR_VPN_PERMISSION", "Android VPN permission has not been granted.", null)
        return@AsyncFunction
      }
      val intent = Intent(context, VeiloraVpnService::class.java).apply {
        action = VeiloraVpnService.ACTION_START_BLOCKER
      }
      ContextCompat.startForegroundService(context, intent)
      promise.resolve(null)
    }

    AsyncFunction("stopBlocker") { promise: Promise ->
      val context = appContext.reactContext
      if (context == null) {
        promise.reject("ERR_NO_CONTEXT", "Android context is unavailable.", null)
        return@AsyncFunction
      }
      val intent = Intent(context, VeiloraVpnService::class.java).apply {
        action = VeiloraVpnService.ACTION_STOP_BLOCKER
      }
      context.startService(intent)
      promise.resolve(null)
    }

    AsyncFunction("getState") {
      return@AsyncFunction VpnStateStore.snapshot().toMap()
    }

    AsyncFunction("setFilterCategories") { categories: List<String> ->
      ZenFilterEngine.instance.setEnabledCategories(categories)
      return@AsyncFunction true
    }

    AsyncFunction("addCustomRule") { rule: String ->
      return@AsyncFunction ZenFilterEngine.instance.addCustomRule(rule)
    }

    AsyncFunction("toggleCustomRule") { rule: String, enabled: Boolean ->
      return@AsyncFunction ZenFilterEngine.instance.toggleCustomRule(rule, enabled)
    }

    AsyncFunction("removeCustomRule") { rule: String ->
      return@AsyncFunction ZenFilterEngine.instance.removeCustomRule(rule)
    }

    AsyncFunction("getCustomRules") {
      return@AsyncFunction ZenFilterEngine.instance.getCustomRules()
    }

    AsyncFunction("getCustomRulesDetailed") {
      return@AsyncFunction ZenFilterEngine.instance.getCustomRulesDetailed()
    }

    AsyncFunction("resetEngineStats") {
      ZenFilterEngine.instance.resetStats()
      VpnStateStore.update { it.copy(
        adsBlockedCount = 0L, trackersBlockedCount = 0L, malwareBlockedCount = 0L,
        queriesTotalCount = 0L, lastBlockedDomain = null, lastBlockedCategory = null,
      ) }
      Unit
    }

    AsyncFunction("getEngineStats") {
      return@AsyncFunction ZenFilterEngine.instance.getStats().toMap()
    }

    AsyncFunction("getRecentBlocked") { limit: Int? ->
      return@AsyncFunction ZenFilterEngine.instance.getRecentBlocked(limit ?: 20).map { it.toMap() }
    }

    AsyncFunction("measurePings") { targets: List<Map<String, Any>>, timeoutMs: Int? ->
      if (targets.isEmpty()) return@AsyncFunction emptyMap<String, Int>()
      val safeTimeout = (timeoutMs ?: 1200).coerceIn(300, 5000)
      val poolSize = min(10, targets.size)
      val pool = Executors.newFixedThreadPool(poolSize)
      val results = ConcurrentHashMap<String, Int>(targets.size)

      try {
        val futures = targets.map { target ->
          pool.submit {
            val id = target["id"] as? String ?: return@submit
            val ip = target["ip"] as? String ?: return@submit
            val rawPort = (target["port"] as? Number)?.toInt() ?: 443
            val port = if (rawPort in 1..65535) rawPort else 443
            results[id] = measureTcpRtt(ip, port, safeTimeout)
          }
        }
        for (future in futures) {
          try {
            future.get()
          } catch (_: Exception) {
          }
        }
      } finally {
        pool.shutdownNow()
        try {
          pool.awaitTermination(500, TimeUnit.MILLISECONDS)
        } catch (_: InterruptedException) {
        }
      }
      return@AsyncFunction results.toMap()
    }

    AsyncFunction("showUpdateNotification") { version: String, releaseUrl: String, notes: String? ->
      val context = appContext.reactContext ?: return@AsyncFunction false
      val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
        ?: return@AsyncFunction false

      val channelId = "veilora_updates"
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val channel = NotificationChannel(
          channelId,
          "App Updates",
          NotificationManager.IMPORTANCE_DEFAULT
        ).apply {
          description = "Notifications when a new Veilora release is available"
        }
        manager.createNotificationChannel(channel)
      }

      val openIntent = Intent(Intent.ACTION_VIEW, Uri.parse(releaseUrl)).apply {
        flags = Intent.FLAG_ACTIVITY_NEW_TASK
      }
      val pendingIntent = PendingIntent.getActivity(
        context,
        41002,
        openIntent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )

      val body = if (!notes.isNullOrBlank()) notes else "Tap to download Veilora v$version"
      val notification = NotificationCompat.Builder(context, channelId)
        .setSmallIcon(android.R.drawable.stat_sys_download_done)
        .setContentTitle("Veilora v$version available")
        .setContentText(body)
        .setStyle(NotificationCompat.BigTextStyle().bigText(body))
        .setContentIntent(pendingIntent)
        .setAutoCancel(true)
        .setPriority(NotificationCompat.PRIORITY_DEFAULT)
        .build()

      manager.notify(41002, notification)
      return@AsyncFunction true
    }
  }

  private fun measureTcpRtt(ip: String, port: Int, timeoutMs: Int): Int {
    val socket = Socket()
    val startNs = SystemClock.elapsedRealtimeNanos()
    return try {
      socket.connect(InetSocketAddress(ip, port), timeoutMs)
      max(1, ((SystemClock.elapsedRealtimeNanos() - startNs) / 1_000_000L).toInt())
    } catch (_: ConnectException) {
      // ECONNREFUSED means the remote host replied with TCP RST (valid RTT for UDP-only servers)
      max(1, ((SystemClock.elapsedRealtimeNanos() - startNs) / 1_000_000L).toInt())
    } catch (_: Exception) {
      -1
    } finally {
      try {
        socket.close()
      } catch (_: Exception) {
      }
    }
  }

  private fun isValidIpAddress(ip: String?): Boolean {
    if (ip.isNullOrBlank()) return false
    return try {
      InetAddress.getByName(ip)
      true
    } catch (_: Exception) {
      false
    }
  }
}

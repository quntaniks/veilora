package com.veilora.vpn

import android.net.LocalServerSocket
import android.net.LocalSocket
import android.net.LocalSocketAddress
import android.net.VpnService
import android.os.ParcelFileDescriptor
import android.system.OsConstants
import android.util.Log
import java.io.BufferedReader
import java.io.File
import java.io.FileDescriptor
import java.io.IOException
import java.io.InputStreamReader
import java.io.OutputStream
import java.net.Inet4Address
import java.net.Inet6Address
import java.net.InetAddress
import java.util.ArrayDeque

/**
 * Speaks the OpenVPN management protocol over a local Unix domain socket,
 * handles socket protection (PROTECTFD) and TUN creation (OPENTUN), and
 * emits real tunnel state changes.
 */
class OpenVpnManagementClient(
  private val service: VeiloraVpnService,
  private val socketFile: File,
  private val customDnsEnabled: Boolean,
  private val customDnsServer: String?,
  private val authUsername: String = "vpn",
  private val authPassword: String = "vpn",
  private val onConnected: (localIp: String?, dnsServers: List<String>) -> Unit,
  private val onStage: (stage: String) -> Unit,
  private val onByteCount: (bytesIn: Long, bytesOut: Long) -> Unit,
  private val onFailureOrExit: (reason: String?) -> Unit,
) {
  companion object {
    private const val TAG = "VeiloraOvpnMgmt"
  }

  @Volatile
  private var serverSocketLocal: LocalSocket? = null
  @Volatile
  private var serverSocket: LocalServerSocket? = null
  @Volatile
  private var clientSocket: LocalSocket? = null
  @Volatile
  private var outputStream: OutputStream? = null
  @Volatile
  private var tunPfd: ParcelFileDescriptor? = null
  @Volatile
  private var closed = false
  @Volatile
  private var tunEstablished = false
  @Volatile
  private var lastError: String? = null
  @Volatile
  private var userRequestedDisconnect = false

  private var localIpv4: String? = null
  private var localIpv4Prefix: Int = 32
  private var mtu: Int = 1500
  private var localIpv6: String? = null
  private var localIpv6Prefix: Int = 64
  private val routesV4 = mutableListOf<Pair<String, Int>>()
  private val routesV6 = mutableListOf<Pair<String, Int>>()
  private val pushedDns = mutableListOf<String>()
  private val searchDomains = mutableListOf<String>()
  private val pendingFds = ArrayDeque<FileDescriptor>()

  fun bind(): Boolean {
    if (socketFile.exists()) {
      socketFile.delete()
    }
    val local = LocalSocket()
    var bound = false
    for (attempt in 0 until 8) {
      try {
        local.bind(LocalSocketAddress(socketFile.absolutePath, LocalSocketAddress.Namespace.FILESYSTEM))
        bound = true
        break
      } catch (_: IOException) {
        Thread.sleep(200)
      }
    }
    if (!bound) {
      try {
        local.close()
      } catch (_: IOException) {}
      return false
    }
    serverSocketLocal = local
    serverSocket = LocalServerSocket(local.fileDescriptor)
    return true
  }

  fun runLoop() {
    try {
      val srv = serverSocket ?: return
      val client = srv.accept()
      clientSocket = client
      outputStream = client.outputStream

      sendCommand("state on\n")
      sendCommand("bytecount 2\n")
      sendCommand("hold release\n")

      val connectTimeoutWatchdog = Thread({
        try {
          Thread.sleep(20_000)
          if (!closed && !tunEstablished && !userRequestedDisconnect) {
            Log.w(TAG, "Connection handshake timed out after 20s.")
            lastError = "Connection to server timed out. Please choose another server."
            sendCommand("signal SIGTERM\n")
          }
        } catch (_: InterruptedException) {}
      }, "veilora-mgmt-watchdog")
      connectTimeoutWatchdog.isDaemon = true
      connectTimeoutWatchdog.start()

      val reader = BufferedReader(InputStreamReader(client.inputStream))
      while (!closed) {
        val line = reader.readLine() ?: break
        try {
          val fds = client.ancillaryFileDescriptors
          if (fds != null) {
            for (fd in fds) {
              pendingFds.addLast(fd)
            }
          }
        } catch (_: IOException) {}
        handleLine(line, client)
      }
    } catch (e: IOException) {
      if (!closed) {
        Log.w(TAG, "Management socket closed: ${e.message}")
      }
    } finally {
      val exitReason = when {
        userRequestedDisconnect -> null
        lastError != null -> lastError
        !tunEstablished -> "Connection terminated before tunnel was established."
        else -> "VPN tunnel closed."
      }
      closeInternal()
      onFailureOrExit(exitReason)
    }
  }

  fun requestDisconnect() {
    userRequestedDisconnect = true
    sendCommand("signal SIGTERM\n")
  }

  fun close() {
    closed = true
    closeInternal()
  }

  private fun closeInternal() {
    try {
      outputStream?.close()
    } catch (_: IOException) {}
    try {
      clientSocket?.close()
    } catch (_: IOException) {}
    try {
      serverSocket?.close()
    } catch (_: IOException) {}
    try {
      serverSocketLocal?.close()
    } catch (_: IOException) {}
    try {
      tunPfd?.close()
    } catch (_: IOException) {}
    outputStream = null
    clientSocket = null
    serverSocket = null
    serverSocketLocal = null
    tunPfd = null
    socketFile.delete()
  }

  @Synchronized
  private fun sendCommand(cmd: String) {
    try {
      val out = outputStream ?: return
      out.write(cmd.toByteArray(Charsets.UTF_8))
      out.flush()
    } catch (e: IOException) {
      Log.w(TAG, "Failed writing management command: ${e.message}")
    }
  }

  private fun handleLine(line: String, client: LocalSocket) {
    when {
      line.startsWith(">HOLD:") -> {
        sendCommand("hold release\n")
      }
      line.startsWith(">STATE:") -> {
        handleStateLine(line.removePrefix(">STATE:"))
      }
      line.startsWith(">BYTECOUNT:") -> {
        val parts = line.removePrefix(">BYTECOUNT:").split(",")
        val inBytes = parts.getOrNull(0)?.toLongOrNull() ?: 0L
        val outBytes = parts.getOrNull(1)?.toLongOrNull() ?: 0L
        onByteCount(inBytes, outBytes)
      }
      line.startsWith(">NEED-OK:") -> {
        handleNeedOk(line.removePrefix(">NEED-OK:"), client)
      }
      line.startsWith(">PASSWORD:") -> {
        handlePasswordQuery(line.removePrefix(">PASSWORD:"))
      }
      line.startsWith(">NEED-STR:") -> {
        lastError = "Server requested interactive authentication, which is not supported for this profile."
        sendCommand("signal SIGTERM\n")
      }
      line.startsWith(">FATAL:") -> {
        lastError = line.removePrefix(">FATAL:").trim()
      }
      line.startsWith(">LOG:") -> {
        val msg = line.removePrefix(">LOG:")
        if (msg.contains("AUTH_FAILED", ignoreCase = true)) {
          lastError = "Authentication failed."
        } else if (msg.contains("TLS Error", ignoreCase = true) || msg.contains("TLS handshake failed", ignoreCase = true)) {
          lastError = "TLS handshake failed."
        } else if (msg.contains("Connection refused", ignoreCase = true)) {
          lastError = "Server refused the connection."
        } else if (msg.contains("Network is unreachable", ignoreCase = true)) {
          lastError = "Network is unreachable."
        }
      }
    }
  }

  private fun handleStateLine(payload: String) {
    val parts = payload.split(",")
    val state = parts.getOrNull(1)?.uppercase() ?: return
    val desc = parts.getOrNull(2).orEmpty()
    when (state) {
      "CONNECTING", "RESOLVE", "TCP_CONNECT", "WAIT", "AUTH", "GET_CONFIG", "ASSIGN_IP", "ADD_ROUTES", "RECONNECTING" -> {
        val stageLabel = when (state) {
          "RESOLVE" -> "Resolving server"
          "TCP_CONNECT" -> "Establishing TCP session"
          "WAIT" -> "Waiting for server reply"
          "AUTH" -> "Authenticating"
          "GET_CONFIG" -> "Receiving tunnel configuration"
          "ASSIGN_IP" -> "Configuring tunnel interface"
          "ADD_ROUTES" -> "Installing routes"
          "RECONNECTING" -> "Reconnecting"
          else -> "Connecting"
        }
        onStage(stageLabel)
      }
      "CONNECTED" -> {
        if (tunEstablished) {
          val activeDns = resolveActiveDnsServers()
          onConnected(localIpv4, activeDns)
        }
      }
      "EXITING" -> {
        if (!userRequestedDisconnect && lastError == null) {
          lastError = when (desc.lowercase()) {
            "auth-failure" -> "Authentication failed."
            "ping-restart" -> "Connection timed out."
            "tls-error" -> "TLS handshake failed."
            "init_instance" -> "Failed to initialize OpenVPN."
            else -> if (desc.isNotBlank()) "Disconnected ($desc)." else "VPN session ended."
          }
        }
      }
    }
  }

  private fun handlePasswordQuery(payload: String) {
    if (payload.contains("'Auth'", ignoreCase = true)) {
      val user = authUsername.ifBlank { "vpn" }
      val pass = authPassword.ifBlank { "vpn" }
      val escapedUser = user.replace("\\", "\\\\").replace("\"", "\\\"")
      val escapedPass = pass.replace("\\", "\\\\").replace("\"", "\\\"")
      sendCommand("username \"Auth\" \"$escapedUser\"\n")
      sendCommand("password \"Auth\" \"$escapedPass\"\n")
    } else {
      Log.w(TAG, "Unhandled password query: $payload")
    }
  }

  private fun handleNeedOk(payload: String, client: LocalSocket) {
    // OpenVPN format: "NEED 'PROTECTFD' CONFIRMATION MSG:<extra>"
    val p1 = payload.indexOf('\'')
    val p2 = if (p1 >= 0) payload.indexOf('\'', p1 + 1) else -1
    val colonIdx = payload.indexOf(':')
    val cmd = if (p1 >= 0 && p2 > p1) {
      payload.substring(p1 + 1, p2).uppercase()
    } else if (colonIdx > 0) {
      payload.substring(0, colonIdx).uppercase()
    } else {
      return
    }
    val arg = if (colonIdx >= 0) payload.substring(colonIdx + 1).trim() else ""

    when (cmd) {
      "PROTECTFD" -> {
        var protected = false
        try {
          val fd = pendingFds.pollFirst() ?: client.ancillaryFileDescriptors?.firstOrNull()
          if (fd != null) {
            val duped = ParcelFileDescriptor.dup(fd)
            try {
              protected = service.protect(duped.fd)
            } finally {
              duped.close()
            }
          }
        } catch (e: Exception) {
          Log.w(TAG, "PROTECTFD failed: ${e.message}")
        }
        sendCommand("needok 'PROTECTFD' ${if (protected) "ok" else "cancel"}\n")
      }
      "IFCONFIG" -> {
        // Format: "<localIp> <netmaskOrRemote> <mtu> <mode>"
        val tokens = arg.split(Regex("\\s+")).filter { it.isNotEmpty() }
        if (tokens.size >= 2) {
          localIpv4 = tokens[0]
          localIpv4Prefix = netmaskOrIpToPrefix(tokens[1])
          mtu = tokens.getOrNull(2)?.toIntOrNull()?.coerceIn(576, 65535) ?: 1500
        }
        sendCommand("needok 'IFCONFIG' ok\n")
      }
      "IFCONFIG6" -> {
        val tokens = arg.split(Regex("\\s+")).filter { it.isNotEmpty() }
        val slash = tokens.firstOrNull()?.split("/")
        if (slash != null && slash.size == 2) {
          localIpv6 = slash[0].trim()
          localIpv6Prefix = slash[1].trim().toIntOrNull() ?: 64
        }
        sendCommand("needok 'IFCONFIG6' ok\n")
      }
      "ROUTE" -> {
        val tokens = arg.split(Regex("\\s+")).filter { it.isNotEmpty() }
        if (tokens.size >= 2) {
          val net = tokens[0]
          val prefix = netmaskToPrefix(tokens[1])
          routesV4.add(net to prefix)
        }
        sendCommand("needok 'ROUTE' ok\n")
      }
      "ROUTE6" -> {
        val tokens = arg.split(Regex("\\s+")).filter { it.isNotEmpty() }
        val slash = tokens.firstOrNull()?.split("/")
        if (slash != null && slash.size == 2) {
          val prefix = slash[1].trim().toIntOrNull() ?: 64
          routesV6.add(slash[0].trim() to prefix)
        }
        sendCommand("needok 'ROUTE6' ok\n")
      }
      "DNSSERVER" -> {
        if (isValidIp(arg)) pushedDns.add(arg)
        sendCommand("needok 'DNSSERVER' ok\n")
      }
      "DNS6SERVER" -> {
        if (isValidIp(arg)) pushedDns.add(arg)
        sendCommand("needok 'DNS6SERVER' ok\n")
      }
      "DNSDOMAIN" -> {
        if (arg.isNotBlank()) searchDomains.add(arg)
        sendCommand("needok 'DNSDOMAIN' ok\n")
      }
      "PERSIST_TUN_ACTION" -> {
        sendCommand("needok 'PERSIST_TUN_ACTION' OPEN_BEFORE_CLOSE\n")
      }
      "OPENTUN" -> {
        val pfd = establishTun()
        if (pfd == null) {
          lastError = "Android denied or failed to create the VPN tunnel interface."
          sendCommand("needok 'OPENTUN' cancel\n")
          return
        }
        tunPfd?.close()
        tunPfd = pfd
        tunEstablished = true
        try {
          client.setFileDescriptorsForSend(arrayOf(pfd.fileDescriptor))
          sendCommand("needok 'OPENTUN' ok\n")
          client.setFileDescriptorsForSend(null)
        } catch (e: IOException) {
          lastError = "Failed to hand off TUN interface to OpenVPN: ${e.message}"
          tunEstablished = false
        }
      }
      else -> {
        sendCommand("needok '$cmd' ok\n")
      }
    }
  }

  private fun establishTun(): ParcelFileDescriptor? {
    val builder = service.Builder()
    builder.setSession("Veilora VPN")
    builder.setMtu(mtu)
    builder.setBlocking(false)

    val ip4 = localIpv4
    if (ip4 != null) {
      builder.addAddress(ip4, localIpv4Prefix)
    }
    val ip6 = localIpv6
    if (ip6 != null) {
      builder.addAddress(ip6, localIpv6Prefix)
    }
    if (ip4 == null && ip6 == null) {
      return null
    }

    val hasDefaultV4 = routesV4.any { it.first == "0.0.0.0" && (it.second == 0 || it.second == 1) }
    if (!hasDefaultV4 && ip4 != null) {
      builder.addRoute("0.0.0.0", 0)
    }
    for ((net, prefix) in routesV4) {
      try {
        builder.addRoute(net, prefix)
      } catch (e: IllegalArgumentException) {
        Log.w(TAG, "Skipping invalid IPv4 route $net/$prefix: ${e.message}")
      }
    }

    if (routesV6.isNotEmpty()) {
      for ((net, prefix) in routesV6) {
        try {
          builder.addRoute(net, prefix)
        } catch (e: IllegalArgumentException) {
          Log.w(TAG, "Skipping invalid IPv6 route $net/$prefix: ${e.message}")
        }
      }
    } else if (ip6 != null) {
      builder.addRoute("::", 0)
    }

    // Allow IPv4/IPv6 families explicitly so unrouted family doesn't leak around the tunnel.
    if (ip4 != null) builder.allowFamily(OsConstants.AF_INET)
    if (ip6 != null) builder.allowFamily(OsConstants.AF_INET6)

    for (dns in resolveActiveDnsServers()) {
      try {
        builder.addDnsServer(dns)
      } catch (e: IllegalArgumentException) {
        Log.w(TAG, "Skipping invalid DNS server $dns: ${e.message}")
      }
    }
    for (domain in searchDomains) {
      builder.addSearchDomain(domain)
    }

    return builder.establish()
  }

  private fun resolveActiveDnsServers(): List<String> {
    if (customDnsEnabled && !customDnsServer.isNullOrBlank() && isValidIp(customDnsServer.trim())) {
      return listOf(customDnsServer.trim())
    }
    if (pushedDns.isNotEmpty()) {
      return pushedDns.distinct()
    }
    return listOf("1.1.1.1", "9.9.9.9")
  }

  private fun isValidIp(value: String): Boolean {
    return try {
      val addr = InetAddress.getByName(value)
      addr is Inet4Address || addr is Inet6Address
    } catch (_: Exception) {
      false
    }
  }

  private fun netmaskToPrefix(mask: String): Int {
    return try {
      val bytes = InetAddress.getByName(mask).address
      var bits = 0
      for (b in bytes) {
        bits += Integer.bitCount(b.toInt() and 0xFF)
      }
      bits.coerceIn(0, 32)
    } catch (_: Exception) {
      32
    }
  }

  private fun netmaskOrIpToPrefix(value: String): Int {
    // OpenVPN IFCONFIG passes either netmask (255.255.255.0) or peer IP (10.8.0.5) for p2p tun.
    val parts = value.split(".")
    val firstOctet = parts.firstOrNull()?.toIntOrNull() ?: 0
    return if (firstOctet >= 128 && value != "255.255.255.255") {
      netmaskToPrefix(value)
    } else {
      32
    }
  }
}

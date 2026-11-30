package com.veilora.vpn

import java.util.Base64

/**
 * Validates and sanitizes untrusted OpenVPN (.ovpn) profiles before passing them
 * to the bundled OpenVPN binary. Rejects script hooks, external file paths,
 * management-interface hijacking, and unsupported L2 (tap) directives.
 */
object OvpnProfileSanitizer {
  private const val MAX_PROFILE_BYTES = 256 * 1024

  private val ALLOWED_INLINE_BLOCKS = setOf(
    "ca",
    "cert",
    "key",
    "tls-auth",
    "tls-crypt",
    "tls-crypt-v2",
    "extra-certs",
  )

  private val REJECTED_DIRECTIVES = setOf(
    "up",
    "down",
    "route-up",
    "route-pre-down",
    "ipchange",
    "client-connect",
    "client-disconnect",
    "learn-address",
    "auth-user-pass-verify",
    "tls-verify",
    "script-security",
    "plugin",
    "shaper",
    "management",
    "management-client",
    "management-hold",
    "management-query-passwords",
    "management-forget-disconnect",
    "daemon",
    "writepid",
    "log",
    "log-append",
    "status",
    "chroot",
    "user",
    "group",
    "cd",
    "setenv",
    "setenv-safe",
    "tmp-dir",
    "ifconfig-pool-persist",
    "crl-verify",
    "capath",
    "askpass",
    "auth-gen-token",
    "ca",
    "cert",
    "key",
    "tls-auth",
    "tls-crypt",
    "tls-crypt-v2",
    "extra-certs",
    "pkcs12",
    "secret",
    "http-proxy-user-pass",
    "cryptoapicert",
    "engine",
    "pkcs11-providers",
    "pkcs11-id",
  )

  private val ALLOWED_DIRECTIVES = setOf(
    "client",
    "tls-client",
    "dev",
    "dev-type",
    "proto",
    "remote",
    "remote-random",
    "resolv-retry",
    "nobind",
    "persist-key",
    "persist-tun",
    "auth",
    "cipher",
    "data-ciphers",
    "data-ciphers-fallback",
    "ncp-ciphers",
    "ncp-disable",
    "comp-lzo",
    "compress",
    "verb",
    "mute",
    "key-direction",
    "remote-cert-tls",
    "verify-x509-name",
    "tls-version-min",
    "tls-cipher",
    "tls-ciphersuites",
    "auth-nocache",
    "reneg-sec",
    "sndbuf",
    "rcvbuf",
    "tun-mtu",
    "mssfix",
    "fragment",
    "keepalive",
    "ping",
    "ping-restart",
    "ping-exit",
    "connect-retry",
    "connect-retry-max",
    "connect-timeout",
    "server-poll-timeout",
    "redirect-gateway",
    "dhcp-option",
    "float",
    "explicit-exit-notify",
    "fast-io",
    "push-peer-info",
    "auth-user-pass",
  )

  private val ALLOWED_PROTOS = setOf(
    "udp", "tcp", "udp4", "tcp4", "udp6", "tcp6", "udp-client", "tcp-client"
  )

  data class SanitizedProfile(
    val configText: String,
    val remoteHost: String,
    val remotePort: Int,
    val protocol: String,
  )

  fun sanitizeBase64(
    ovpnBase64: String,
    managementSocketPath: String,
    protocolOverride: String? = null,
    useVpnGateAuth: Boolean = true,
  ): SanitizedProfile {
    val trimmedB64 = ovpnBase64.trim()
    if (trimmedB64.isEmpty()) {
      throw IllegalArgumentException("VPN profile is empty.")
    }

    val decoded = try {
      Base64.getMimeDecoder().decode(trimmedB64)
    } catch (e: IllegalArgumentException) {
      throw IllegalArgumentException("VPN profile is not valid Base64.", e)
    }

    if (decoded.isEmpty() || decoded.size > MAX_PROFILE_BYTES) {
      throw IllegalArgumentException("VPN profile size is invalid or exceeds 256 KB.")
    }
    if (decoded.any { it == 0.toByte() }) {
      throw IllegalArgumentException("VPN profile contains invalid binary data.")
    }

    val rawText = decoded.toString(Charsets.UTF_8)
    return sanitizeText(rawText, managementSocketPath, protocolOverride, useVpnGateAuth)
  }

  fun sanitizeText(
    rawText: String,
    managementSocketPath: String,
    protocolOverride: String? = null,
    useVpnGateAuth: Boolean = true,
  ): SanitizedProfile {
    val lines = rawText.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    val outLines = mutableListOf<String>()

    var currentBlock: String? = null
    var hasRemote = false
    var hasCa = false
    var firstRemoteHost = ""
    var firstRemotePort = 1194
    var profileProto = "udp"
    var hasExplicitProto = false

    for (rawLine in lines) {
      val trimmed = rawLine.trim()
      if (trimmed.isEmpty()) continue

      if (currentBlock != null) {
        if (trimmed == "</$currentBlock>") {
          outLines.add(trimmed)
          if (currentBlock == "ca") hasCa = true
          currentBlock = null
        } else {
          if (trimmed.startsWith("<") && trimmed.endsWith(">")) {
            throw IllegalArgumentException("Nested block '$trimmed' inside <$currentBlock> is not allowed.")
          }
          outLines.add(rawLine.trimEnd())
        }
        continue
      }

      if (trimmed.startsWith("#") || trimmed.startsWith(";")) {
        continue
      }

      if (trimmed.startsWith("<") && trimmed.endsWith(">")) {
        if (trimmed.startsWith("</")) {
          throw IllegalArgumentException("Unexpected closing tag: $trimmed")
        }
        val tagName = trimmed.substring(1, trimmed.length - 1).lowercase()
        if (tagName !in ALLOWED_INLINE_BLOCKS) {
          throw IllegalArgumentException("Unsupported inline block '<$tagName>' in VPN profile.")
        }
        currentBlock = tagName
        outLines.add("<$tagName>")
        continue
      }

      val tokens = tokenizeLine(trimmed)
      if (tokens.isEmpty()) continue
      val directive = tokens[0].lowercase()

      if (directive in REJECTED_DIRECTIVES) {
        throw IllegalArgumentException("Rejected unsafe or unsupported OpenVPN directive: '$directive'.")
      }
      if (directive !in ALLOWED_DIRECTIVES) {
        throw IllegalArgumentException("Unsupported OpenVPN directive: '$directive'.")
      }

      when (directive) {
        "dev" -> {
          val devArg = tokens.getOrNull(1)?.lowercase()
          if (devArg != "tun" && devArg != null && !devArg.startsWith("tun")) {
            throw IllegalArgumentException("Only 'dev tun' is supported on Android (found 'dev $devArg').")
          }
          outLines.add("dev tun")
        }
        "dev-type" -> {
          val typeArg = tokens.getOrNull(1)?.lowercase()
          if (typeArg != "tun") {
            throw IllegalArgumentException("Only 'dev-type tun' is supported on Android.")
          }
          outLines.add("dev-type tun")
        }
        "auth-user-pass" -> {
          if (tokens.size > 1) {
            throw IllegalArgumentException("'auth-user-pass' with external file path is not allowed.")
          }
          outLines.add("auth-user-pass")
        }
        "proto" -> {
          val p = tokens.getOrNull(1)?.lowercase()
            ?: throw IllegalArgumentException("'proto' directive requires an argument.")
          if (p !in ALLOWED_PROTOS) {
            throw IllegalArgumentException("Unsupported protocol '$p'.")
          }
          hasExplicitProto = true
          profileProto = if (p.startsWith("tcp")) "tcp-client" else "udp"
          outLines.add("proto $p")
        }
        "remote" -> {
          val host = tokens.getOrNull(1)
            ?: throw IllegalArgumentException("'remote' directive requires a host.")
          val portStr = tokens.getOrNull(2) ?: "1194"
          val port = portStr.toIntOrNull()
            ?: throw IllegalArgumentException("Invalid remote port '$portStr'.")
          if (port !in 1..65535) {
            throw IllegalArgumentException("Remote port out of range: $port.")
          }
          if (!isValidHost(host)) {
            throw IllegalArgumentException("Invalid remote host: '$host'.")
          }
          val remoteProto = tokens.getOrNull(3)?.lowercase()
          if (remoteProto != null && remoteProto !in ALLOWED_PROTOS) {
            throw IllegalArgumentException("Unsupported remote protocol '$remoteProto'.")
          }
          if (!hasRemote) {
            firstRemoteHost = host
            firstRemotePort = port
            if (remoteProto != null && !hasExplicitProto) {
              profileProto = if (remoteProto.startsWith("tcp")) "tcp-client" else "udp"
            }
          }
          hasRemote = true
          outLines.add(trimmed)
        }
        "resolv-retry" -> {
          // Bound DNS resolution retries so unreachable hosts fail promptly.
          outLines.add("resolv-retry 10")
        }
        "persist-tun" -> {
          // Appended explicitly in controlled section.
        }
        else -> outLines.add(trimmed)
      }
    }

    if (currentBlock != null) {
      throw IllegalArgumentException("Unclosed <$currentBlock> block in VPN profile.")
    }
    if (!hasRemote) {
      throw IllegalArgumentException("VPN profile does not specify a 'remote' server.")
    }
    if (!hasCa) {
      throw IllegalArgumentException("VPN profile is missing an inline <ca> certificate.")
    }

    // Apply explicit protocol override only when requested.
    if (protocolOverride == "openvpn-udp" || protocolOverride == "openvpn-tcp") {
      val desired = if (protocolOverride == "openvpn-tcp") "tcp-client" else "udp"
      profileProto = desired
      outLines.removeAll { it.lowercase().startsWith("proto ") }
      outLines.add("proto $desired")
    }

    // Controlled Veilora management & timeout directives.
    if (useVpnGateAuth && !outLines.any { it.trim().startsWith("auth-user-pass") }) {
      outLines.add("auth-user-pass")
    }
    outLines.add("persist-tun")
    outLines.add("connect-timeout 15")
    outLines.add("connect-retry-max 2")
    outLines.add("management $managementSocketPath unix")
    outLines.add("management-client")
    outLines.add("management-query-passwords")
    outLines.add("management-hold")
    outLines.add("machine-readable-output")
    outLines.add("verb 3")

    return SanitizedProfile(
      configText = outLines.joinToString("\n") + "\n",
      remoteHost = firstRemoteHost,
      remotePort = firstRemotePort,
      protocol = profileProto,
    )
  }

  private fun isValidHost(host: String): Boolean {
    if (host.isEmpty() || host.length > 253) return false
    return host.all { it.isLetterOrDigit() || it == '.' || it == '-' || it == ':' }
  }

  private fun tokenizeLine(line: String): List<String> {
    val tokens = mutableListOf<String>()
    val current = StringBuilder()
    var inQuotes = false
    var escaped = false
    for (ch in line) {
      when {
        escaped -> {
          current.append(ch)
          escaped = false
        }
        ch == '\\' -> escaped = true
        ch == '"' -> inQuotes = !inQuotes
        ch.isWhitespace() && !inQuotes -> {
          if (current.isNotEmpty()) {
            tokens.add(current.toString())
            current.setLength(0)
          }
        }
        else -> current.append(ch)
      }
    }
    if (current.isNotEmpty()) tokens.add(current.toString())
    return tokens
  }
}

package com.veilora.vpn

import android.app.Activity
import android.content.Intent
import android.net.VpnService
import androidx.core.content.ContextCompat
import com.veilora.vpn.engine.ZenFilterEngine
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.net.InetAddress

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

    AsyncFunction("getEngineStats") {
      return@AsyncFunction ZenFilterEngine.instance.getStats().toMap()
    }

    AsyncFunction("getRecentBlocked") { limit: Int? ->
      return@AsyncFunction ZenFilterEngine.instance.getRecentBlocked(limit ?: 20).map { it.toMap() }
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

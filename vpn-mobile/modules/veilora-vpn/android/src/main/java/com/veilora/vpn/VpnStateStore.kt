package com.veilora.vpn

import java.util.concurrent.CopyOnWriteArraySet

enum class TunnelStatus(val wireValue: String) {
  DISCONNECTED("disconnected"),
  CONNECTING("connecting"),
  CONNECTED("connected"),
}

data class VpnStateSnapshot(
  val status: TunnelStatus = TunnelStatus.DISCONNECTED,
  val stage: String = "idle",
  val error: String? = null,
  val serverId: String? = null,
  val serverName: String? = null,
  val countryLong: String? = null,
  val countryShort: String? = null,
  val localIp: String? = null,
  val dnsServers: List<String> = emptyList(),
  val bytesIn: Long = 0L,
  val bytesOut: Long = 0L,
  val connectedAt: Long? = null,
  val isBlockerActive: Boolean = false,
  val adsBlockedCount: Long = 0L,
  val trackersBlockedCount: Long = 0L,
  val malwareBlockedCount: Long = 0L,
  val queriesTotalCount: Long = 0L,
  val lastBlockedDomain: String? = null,
  val lastBlockedCategory: String? = null,
  val activeRulesCount: Int = 0,
) {
  fun toMap(): Map<String, Any?> = mapOf(
    "status" to status.wireValue,
    "stage" to stage,
    "error" to error,
    "serverId" to serverId,
    "serverName" to serverName,
    "countryLong" to countryLong,
    "countryShort" to countryShort,
    "localIp" to localIp,
    "dnsServers" to dnsServers,
    "bytesIn" to bytesIn.toDouble(),
    "bytesOut" to bytesOut.toDouble(),
    "connectedAt" to connectedAt?.toDouble(),
    "isBlockerActive" to isBlockerActive,
    "adsBlockedCount" to adsBlockedCount.toDouble(),
    "trackersBlockedCount" to trackersBlockedCount.toDouble(),
    "malwareBlockedCount" to malwareBlockedCount.toDouble(),
    "queriesTotalCount" to queriesTotalCount.toDouble(),
    "lastBlockedDomain" to lastBlockedDomain,
    "lastBlockedCategory" to lastBlockedCategory,
    "activeRulesCount" to activeRulesCount,
  )
}

object VpnStateStore {
  @Volatile
  private var current = VpnStateSnapshot()
  private val listeners = CopyOnWriteArraySet<(VpnStateSnapshot) -> Unit>()

  fun snapshot(): VpnStateSnapshot = current

  @Synchronized
  fun update(transform: (VpnStateSnapshot) -> VpnStateSnapshot) {
    val next = transform(current)
    current = next
    for (listener in listeners) {
      listener(next)
    }
  }

  fun addListener(listener: (VpnStateSnapshot) -> Unit): () -> Unit {
    listeners.add(listener)
    return { listeners.remove(listener) }
  }
}

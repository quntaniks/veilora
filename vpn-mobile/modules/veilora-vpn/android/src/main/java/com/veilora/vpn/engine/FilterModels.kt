package com.veilora.vpn.engine

data class BlockedDomainEvent(
  val domain: String,
  val category: String,
  val matchedRule: String,
  val timestamp: Long = System.currentTimeMillis(),
) {
  fun toMap(): Map<String, Any> = mapOf(
    "id" to "${timestamp}_${domain.hashCode()}",
    "domain" to domain,
    "category" to category,
    "matchedRule" to matchedRule,
    "timestamp" to timestamp,
  )
}

sealed class FilterResult {
  object Allow : FilterResult()
  data class Blocked(
    val category: String,
    val rule: String,
    val domain: String,
  ) : FilterResult()
}

data class EngineStatsSnapshot(
  val totalQueries: Long,
  val adsBlocked: Long,
  val trackersBlocked: Long,
  val malwareBlocked: Long,
  val socialBlocked: Long,
  val adultBlocked: Long,
  val customBlocked: Long,
  val bandwidthSavedKb: Long,
  val activeRuleCount: Int,
) {
  fun toMap(): Map<String, Any> = mapOf(
    "totalQueries" to totalQueries,
    "adsBlocked" to adsBlocked,
    "trackersBlocked" to trackersBlocked,
    "malwareBlocked" to malwareBlocked,
    "socialBlocked" to socialBlocked,
    "adultBlocked" to adultBlocked,
    "customBlocked" to customBlocked,
    "bandwidthSavedKb" to bandwidthSavedKb,
    "activeRuleCount" to activeRuleCount,
  )
}

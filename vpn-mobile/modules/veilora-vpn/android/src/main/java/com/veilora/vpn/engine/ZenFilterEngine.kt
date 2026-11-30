package com.veilora.vpn.engine

import android.content.Context
import android.content.SharedPreferences
import android.util.Log
import java.io.BufferedReader
import java.io.InputStreamReader
import java.util.concurrent.ConcurrentLinkedDeque
import java.util.concurrent.CopyOnWriteArraySet
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong

/**
 * Zen-like high performance ad & privacy protection engine for Android.
 * Evaluates DNS queries against multiple filter list categories (Ads, Trackers,
 * Malware, Social, Adult, Custom) with microsecond Trie matching, whitelist
 * exception handling, and real-time telemetry.
 */
class ZenFilterEngine private constructor() {

  companion object {
    private const val TAG = "ZenFilterEngine"
    private const val PREFS_NAME = "veilora_filter_engine"
    private const val KEY_CUSTOM_RULES = "custom_rules"
    private const val MAX_RECENT_BLOCKED = 50

    val instance: ZenFilterEngine by lazy { ZenFilterEngine() }
  }

  private val initialized = AtomicBoolean(false)
  private val blockTrie = DomainTrie()
  private val whitelistTrie = DomainTrie()

  private val enabledCategories = CopyOnWriteArraySet<String>(
    setOf("ads", "trackers", "malware", "custom")
  )

  // Counters
  private val totalQueries = AtomicLong(0)
  private val adsBlocked = AtomicLong(0)
  private val trackersBlocked = AtomicLong(0)
  private val malwareBlocked = AtomicLong(0)
  private val socialBlocked = AtomicLong(0)
  private val adultBlocked = AtomicLong(0)
  private val customBlocked = AtomicLong(0)

  private val recentBlocked = ConcurrentLinkedDeque<BlockedDomainEvent>()
  private var prefs: SharedPreferences? = null

  fun initialize(context: Context) {
    if (initialized.getAndSet(true)) return

    prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    Thread({
      try {
        val startTime = System.currentTimeMillis()
        loadAssetList(context, "filter_lists/ads.txt", "ads")
        loadAssetList(context, "filter_lists/trackers.txt", "trackers")
        loadAssetList(context, "filter_lists/malware.txt", "malware")
        loadAssetList(context, "filter_lists/social.txt", "social")
        loadAssetList(context, "filter_lists/adult.txt", "adult")
        loadCustomRulesFromPrefs()

        val elapsed = System.currentTimeMillis() - startTime
        Log.i(
          TAG,
          "Zen Filter Engine initialized with ${blockTrie.size()} active rules and ${whitelistTrie.size()} whitelist rules in ${elapsed}ms."
        )
      } catch (e: Exception) {
        Log.e(TAG, "Error initializing Zen Filter Engine: ${e.message}", e)
      }
    }, "zen-engine-init").start()
  }

  private fun loadAssetList(context: Context, assetPath: String, category: String) {
    try {
      context.assets.open(assetPath).use { stream ->
        BufferedReader(InputStreamReader(stream, Charsets.UTF_8)).use { reader ->
          var line = reader.readLine()
          while (line != null) {
            parseAndInsertRule(line.trim(), category)
            line = reader.readLine()
          }
        }
      }
    } catch (e: Exception) {
      Log.w(TAG, "Failed to load asset list $assetPath: ${e.message}")
    }
  }

  private fun loadCustomRulesFromPrefs() {
    val saved = prefs?.getStringSet(KEY_CUSTOM_RULES, emptySet()) ?: return
    for (rule in saved) {
      if (!rule.startsWith("! ")) {
        parseAndInsertRule(rule, "custom")
      }
    }
  }

  fun parseAndInsertRule(rawRule: String, category: String): Boolean {
    val line = rawRule.trim()
    if (line.isEmpty() || line.startsWith("!") || line.startsWith("#") || line.startsWith("[")) {
      return false
    }

    // Whitelist rule: @@||example.com^ or @@example.com
    if (line.startsWith("@@")) {
      val domain = extractDomainFromRule(line.substring(2))
      if (domain.isNotBlank()) {
        whitelistTrie.insert(domain, "whitelist", line)
        return true
      }
      return false
    }

    // Hosts file format: 0.0.0.0 example.com or 127.0.0.1 example.com
    if (line.startsWith("0.0.0.0 ") || line.startsWith("127.0.0.1 ")) {
      val parts = line.split("\\s+".toRegex())
      if (parts.size >= 2) {
        val domain = parts[1].trim().trimEnd('.').lowercase()
        if (domain.isNotBlank() && domain != "localhost") {
          blockTrie.insert(domain, category, "0.0.0.0 $domain")
          return true
        }
      }
      return false
    }

    // Standard Adblock domain rule: ||example.com^
    val domain = extractDomainFromRule(line)
    if (domain.isNotBlank()) {
      blockTrie.insert(domain, category, line)
      return true
    }

    return false
  }

  private fun extractDomainFromRule(rule: String): String {
    var d = rule.trim()
    if (d.startsWith("||")) d = d.substring(2)
    if (d.startsWith("*.")) d = d.substring(2)
    if (d.startsWith("http://")) d = d.substring(7)
    if (d.startsWith("https://")) d = d.substring(8)

    // Strip trailing options, e.g. ^$third-party or ^
    val caretIdx = d.indexOf('^')
    if (caretIdx != -1) {
      d = d.substring(0, caretIdx)
    }
    val slashIdx = d.indexOf('/')
    if (slashIdx != -1) {
      d = d.substring(0, slashIdx)
    }
    val dollarIdx = d.indexOf('$')
    if (dollarIdx != -1) {
      d = d.substring(0, dollarIdx)
    }

    return d.trim().trimEnd('.').lowercase()
  }

  /**
   * Evaluates a domain query against the active rule engine.
   */
  fun evaluate(domain: String): FilterResult {
    val clean = domain.trim().trimEnd('.').lowercase()
    if (clean.isBlank()) return FilterResult.Allow

    totalQueries.incrementAndGet()

    // 1. Whitelist takes precedence (Zen engine principle)
    if (whitelistTrie.match(clean) != null) {
      return FilterResult.Allow
    }

    // 2. Check Block Trie
    val match = blockTrie.match(clean)
    if (match != null) {
      val (category, rule) = match
      if (enabledCategories.contains(category)) {
        recordBlocked(clean, category, rule)
        return FilterResult.Blocked(category = category, rule = rule, domain = clean)
      }
    }

    // 3. Built-in fallback heuristics for common tracker subdomains
    if (enabledCategories.contains("ads") && (clean.startsWith("ads.") || clean.startsWith("adserver.") || clean.startsWith("ad."))) {
      recordBlocked(clean, "ads", "heuristic:ads")
      return FilterResult.Blocked(category = "ads", rule = "heuristic:ads", domain = clean)
    }

    if (enabledCategories.contains("trackers") && (clean.startsWith("telemetry.") || clean.startsWith("tracker.") || clean.startsWith("analytics."))) {
      recordBlocked(clean, "trackers", "heuristic:trackers")
      return FilterResult.Blocked(category = "trackers", rule = "heuristic:trackers", domain = clean)
    }

    return FilterResult.Allow
  }

  private fun recordBlocked(domain: String, category: String, rule: String) {
    when (category) {
      "ads" -> adsBlocked.incrementAndGet()
      "trackers" -> trackersBlocked.incrementAndGet()
      "malware" -> malwareBlocked.incrementAndGet()
      "social" -> socialBlocked.incrementAndGet()
      "adult" -> adultBlocked.incrementAndGet()
      "custom" -> customBlocked.incrementAndGet()
      else -> adsBlocked.incrementAndGet()
    }

    val event = BlockedDomainEvent(
      domain = domain,
      category = category,
      matchedRule = rule,
      timestamp = System.currentTimeMillis(),
    )

    recentBlocked.addFirst(event)
    while (recentBlocked.size > MAX_RECENT_BLOCKED) {
      recentBlocked.pollLast()
    }
  }

  fun setEnabledCategories(categories: Collection<String>) {
    enabledCategories.clear()
    enabledCategories.addAll(categories)
    Log.d(TAG, "Active filter categories updated: $enabledCategories")
  }

  fun getEnabledCategories(): Set<String> = enabledCategories.toSet()

  fun addCustomRule(ruleText: String): Boolean {
    val clean = ruleText.trim()
    if (clean.isBlank()) return false
    val activeRule = if (clean.startsWith("! ")) clean.substring(2).trim() else clean

    val inserted = parseAndInsertRule(activeRule, "custom")
    if (inserted) {
      val set = prefs?.getStringSet(KEY_CUSTOM_RULES, emptySet())?.toMutableSet() ?: mutableSetOf()
      set.remove("! $activeRule")
      set.add(activeRule)
      prefs?.edit()?.putStringSet(KEY_CUSTOM_RULES, set)?.apply()
    }
    return inserted
  }

  fun toggleCustomRule(rawRule: String, enabled: Boolean): Boolean {
    val clean = rawRule.trim()
    val activeRule = if (clean.startsWith("! ")) clean.substring(2).trim() else clean
    val domain = extractDomainFromRule(activeRule)
    val set = prefs?.getStringSet(KEY_CUSTOM_RULES, emptySet())?.toMutableSet() ?: mutableSetOf()

    set.remove(activeRule)
    set.remove("! $activeRule")

    if (enabled) {
      set.add(activeRule)
      parseAndInsertRule(activeRule, "custom")
    } else {
      set.add("! $activeRule")
      if (activeRule.startsWith("@@")) {
        whitelistTrie.remove(domain)
      } else {
        blockTrie.remove(domain)
      }
    }

    prefs?.edit()?.putStringSet(KEY_CUSTOM_RULES, set)?.apply()
    return true
  }

  fun removeCustomRule(ruleText: String): Boolean {
    val clean = ruleText.trim()
    if (clean.isBlank()) return false
    val activeRule = if (clean.startsWith("! ")) clean.substring(2).trim() else clean
    val domain = extractDomainFromRule(activeRule)

    val removed = if (activeRule.startsWith("@@")) {
      whitelistTrie.remove(domain)
    } else {
      blockTrie.remove(domain)
    }

    val set = prefs?.getStringSet(KEY_CUSTOM_RULES, emptySet())?.toMutableSet() ?: mutableSetOf()
    set.remove(activeRule)
    set.remove("! $activeRule")
    prefs?.edit()?.putStringSet(KEY_CUSTOM_RULES, set)?.apply()
    return removed || true
  }

  fun getCustomRules(): List<String> {
    val set = prefs?.getStringSet(KEY_CUSTOM_RULES, emptySet()) ?: emptySet()
    return set.map { if (it.startsWith("! ")) it.substring(2).trim() else it }
  }

  fun getCustomRulesDetailed(): List<Map<String, Any>> {
    val set = prefs?.getStringSet(KEY_CUSTOM_RULES, emptySet()) ?: emptySet()
    return set.map { entry ->
      val isDisabled = entry.startsWith("! ")
      val text = if (isDisabled) entry.substring(2).trim() else entry
      mapOf(
        "text" to text,
        "enabled" to !isDisabled,
      )
    }
  }

  fun resetStats() {
    totalQueries.set(0)
    adsBlocked.set(0)
    trackersBlocked.set(0)
    malwareBlocked.set(0)
    socialBlocked.set(0)
    adultBlocked.set(0)
    customBlocked.set(0)
    recentBlocked.clear()
  }

  fun getStats(): EngineStatsSnapshot {
    val totalBlocked = adsBlocked.get() + trackersBlocked.get() + malwareBlocked.get() +
      socialBlocked.get() + adultBlocked.get() + customBlocked.get()
    return EngineStatsSnapshot(
      totalQueries = totalQueries.get(),
      adsBlocked = adsBlocked.get(),
      trackersBlocked = trackersBlocked.get(),
      malwareBlocked = malwareBlocked.get(),
      socialBlocked = socialBlocked.get(),
      adultBlocked = adultBlocked.get(),
      customBlocked = customBlocked.get(),
      bandwidthSavedKb = totalBlocked * 35L,
      activeRuleCount = blockTrie.size(),
    )
  }

  fun getRecentBlocked(limit: Int = 20): List<BlockedDomainEvent> {
    return recentBlocked.take(limit)
  }

  fun getActiveRuleCount(): Int = blockTrie.size()
}

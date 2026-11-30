package com.veilora.vpn.engine

import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger

/**
 * Reverse domain Trie for microsecond suffix matching of domain names.
 * For example, inserting "doubleclick.net" creates:
 * root -> "net" -> "doubleclick" (terminal, category="ads")
 * Searching "pagead2.googlesyndication.com" checks "com" -> "googlesyndication" -> etc.
 */
class DomainTrie {

  class Node {
    val children = ConcurrentHashMap<String, Node>()
    @Volatile var isTerminal: Boolean = false
    @Volatile var category: String? = null
    @Volatile var ruleText: String? = null
  }

  private val root = Node()
  private val nodeCount = AtomicInteger(0)

  fun insert(domain: String, category: String, ruleText: String = "||$domain^") {
    val clean = domain.trim().trimEnd('.').lowercase()
    if (clean.isBlank()) return

    val labels = clean.split('.').reversed()
    var current = root

    for (label in labels) {
      if (label.isBlank()) continue
      current = current.children.computeIfAbsent(label) { Node() }
    }

    if (!current.isTerminal) {
      current.isTerminal = true
      current.category = category
      current.ruleText = ruleText
      nodeCount.incrementAndGet()
    } else {
      current.category = category
      current.ruleText = ruleText
    }
  }

  fun remove(domain: String): Boolean {
    val clean = domain.trim().trimEnd('.').lowercase()
    if (clean.isBlank()) return false

    val labels = clean.split('.').reversed()
    var current = root

    for (label in labels) {
      current = current.children[label] ?: return false
    }

    return if (current.isTerminal) {
      current.isTerminal = false
      current.category = null
      current.ruleText = null
      nodeCount.decrementAndGet()
      true
    } else {
      false
    }
  }

  /**
   * Matches a query domain against the Trie.
   * If any suffix matches a terminal node (e.g. "sub.doubleclick.net" matches terminal "doubleclick.net"),
   * returns a Pair of (Category, RuleText).
   * Otherwise returns null.
   */
  fun match(domain: String): Pair<String, String>? {
    val clean = domain.trim().trimEnd('.').lowercase()
    if (clean.isBlank()) return null

    val labels = clean.split('.').reversed()
    var current = root

    for (label in labels) {
      current = current.children[label] ?: return null
      if (current.isTerminal) {
        val cat = current.category ?: "general"
        val rule = current.ruleText ?: "||$clean^"
        return Pair(cat, rule)
      }
    }

    return null
  }

  fun clear() {
    root.children.clear()
    nodeCount.set(0)
  }

  fun size(): Int = nodeCount.get()
}

package com.veilora.vpn

internal object YoutubeFilter {
  private val pages = setOf("youtube.com", "m.youtube.com", "www.youtube.com")
  private val adHosts = listOf("doubleclick.net", "googlesyndication.com", "googleadservices.com")
  private val adPaths = listOf("/pagead", "/get_midroll_info", "/api/stats/ads", "/youtubei/v1/player/ad_break")

  fun isPage(host: String) = host.lowercase() in pages

  fun blocks(host: String, path: String): Boolean {
    val domain = host.lowercase().trimEnd('.')
    if (adHosts.any { domain == it || domain.endsWith(".$it") }) return true
    return isPage(domain) && adPaths.any { path == it || path.startsWith("$it/") }
  }
}

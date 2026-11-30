package com.veilora.vpn

import com.veilora.vpn.engine.FilterResult
import com.veilora.vpn.engine.ZenFilterEngine
import java.net.InetAddress
import java.nio.ByteBuffer

/**
 * Lightweight in-memory DNS packet filter for IPv4 UDP packets.
 * Inspects DNS queries arriving on TUN, detects ad and tracker domains,
 * and synthesizes 0.0.0.0 sinkhole responses in-place.
 */
object DnsPacketFilter {

  private val KNOWN_AD_DOMAINS = setOf(
    "googleadservices.com",
    "googlesyndication.com",
    "doubleclick.net",
    "pagead2.googlesyndication.com",
    "adservice.google.com",
    "adnxs.com",
    "criteo.com",
    "taboola.com",
    "outbrain.com",
    "rubiconproject.com",
    "amazon-adsystem.com",
    "pubmatic.com",
    "openx.net",
    "scorecardresearch.com",
    "quantserve.com",
    "applovin.com",
    "adcolony.com",
    "vungle.com",
    "chartboost.com",
    "inmobi.com",
    "adjust.com",
    "appsflyer.com",
    "branch.io",
    "kochava.com",
    "flurry.com",
    "adguard-dns.com",
  )

  fun isAdDomain(domain: String): Boolean {
    val res = ZenFilterEngine.instance.evaluate(domain)
    if (res is FilterResult.Blocked) return true

    val clean = domain.trim().trimEnd('.').lowercase()
    if (clean.isEmpty()) return false

    // Direct match
    if (clean in KNOWN_AD_DOMAINS) return true

    // Suffix match (e.g. sub.doubleclick.net)
    for (ad in KNOWN_AD_DOMAINS) {
      if (clean.endsWith(".$ad")) return true
    }

    // Common ad subdomains & keywords
    if (clean.startsWith("ads.") || clean.startsWith("ad.") || clean.startsWith("track.") ||
        clean.startsWith("tracker.") || clean.startsWith("telemetry.") || clean.startsWith("analytics.")) {
      return true
    }
    if (clean.contains(".ads.") || clean.contains(".adserver.") || clean.contains("pixel.facebook.com")) {
      return true
    }

    return false
  }

  data class DnsQuery(
    val domain: String,
    val qType: Int,
    val isBlocked: Boolean,
    val category: String? = null,
    val transactionId: Short,
  )

  /**
   * Inspects an IPv4 UDP packet. If it's a DNS query (dest port 53),
   * returns the parsed DnsQuery; otherwise null.
   */
  fun parseDnsQuery(packet: ByteArray, length: Int): DnsQuery? {
    if (length < 28 + 12) return null // IP (20) + UDP (8) + DNS Header (12)

    val versionAndIhl = packet[0].toInt() and 0xFF
    val version = versionAndIhl ushr 4
    if (version != 4) return null
    val ihl = (versionAndIhl and 0x0F) * 4
    if (length < ihl + 8 + 12) return null

    val protocol = packet[9].toInt() and 0xFF
    if (protocol != 17) return null // UDP only

    val destPort = ((packet[ihl + 2].toInt() and 0xFF) shl 8) or (packet[ihl + 3].toInt() and 0xFF)
    if (destPort != 53) return null

    val dnsOffset = ihl + 8
    val flags = ((packet[dnsOffset + 2].toInt() and 0xFF) shl 8) or (packet[dnsOffset + 3].toInt() and 0xFF)
    val isQuery = (flags and 0x8000) == 0
    if (!isQuery) return null

    val qdCount = ((packet[dnsOffset + 4].toInt() and 0xFF) shl 8) or (packet[dnsOffset + 5].toInt() and 0xFF)
    if (qdCount < 1) return null

    val txId = (((packet[dnsOffset].toInt() and 0xFF) shl 8) or (packet[dnsOffset + 1].toInt() and 0xFF)).toShort()

    // Read QNAME
    var pos = dnsOffset + 12
    val domainParts = mutableListOf<String>()
    while (pos < length) {
      val len = packet[pos].toInt() and 0xFF
      if (len == 0) {
        pos++
        break
      }
      if ((len and 0xC0) != 0) { // Pointer not supported in query QNAME
        return null
      }
      pos++
      if (pos + len > length) return null
      val part = String(packet, pos, len, Charsets.US_ASCII)
      domainParts.add(part)
      pos += len
    }

    if (pos + 4 > length) return null
    val qType = ((packet[pos].toInt() and 0xFF) shl 8) or (packet[pos + 1].toInt() and 0xFF)
    val domain = domainParts.joinToString(".")

    val filterResult = ZenFilterEngine.instance.evaluate(domain)
    val isBlocked = filterResult is FilterResult.Blocked || isAdDomain(domain)
    val category = (filterResult as? FilterResult.Blocked)?.category ?: if (isBlocked) "Advertisements" else null

    return DnsQuery(
      domain = domain,
      qType = qType,
      isBlocked = isBlocked,
      category = category,
      transactionId = txId,
    )
  }

  /**
   * Synthesizes an IPv4 UDP DNS response resolving the query to 0.0.0.0.
   */
  fun createSinkholeResponse(queryPacket: ByteArray, queryLength: Int): ByteArray? {
    if (queryLength < 28 + 12) return null

    val versionAndIhl = queryPacket[0].toInt() and 0xFF
    val ihl = (versionAndIhl and 0x0F) * 4
    val dnsOffset = ihl + 8

    // Find end of Question section
    var pos = dnsOffset + 12
    while (pos < queryLength) {
      val len = queryPacket[pos].toInt() and 0xFF
      if (len == 0) {
        pos++
        break
      }
      pos += 1 + len
    }
    pos += 4 // QTYPE (2) + QCLASS (2)
    if (pos > queryLength) return null

    val questionLength = pos - (dnsOffset + 12)

    // Construct Answer record: Pointer to QNAME (2) + Type A (2) + Class IN (2) + TTL (4) + RDLENGTH (2) + 0.0.0.0 (4) = 16 bytes
    val answerRecordLength = 16
    val responseDnsLength = 12 + questionLength + answerRecordLength
    val totalLength = 20 + 8 + responseDnsLength
    val out = ByteArray(totalLength)

    // 1. IP Header (20 bytes)
    out[0] = 0x45.toByte() // IPv4, IHL = 5
    out[1] = 0x00.toByte()
    out[2] = ((totalLength ushr 8) and 0xFF).toByte()
    out[3] = (totalLength and 0xFF).toByte()
    out[4] = 0x00.toByte()
    out[5] = 0x00.toByte()
    out[6] = 0x40.toByte() // Don't fragment
    out[7] = 0x00.toByte()
    out[8] = 0x40.toByte() // TTL = 64
    out[9] = 17.toByte()   // UDP

    // Swap Source and Destination IPs
    System.arraycopy(queryPacket, 16, out, 12, 4) // Source IP = Query Dest IP
    System.arraycopy(queryPacket, 12, out, 16, 4) // Dest IP = Query Source IP

    // Calculate IP Checksum
    val ipChecksum = computeIpChecksum(out, 0, 20)
    out[10] = ((ipChecksum ushr 8) and 0xFF).toByte()
    out[11] = (ipChecksum and 0xFF).toByte()

    // 2. UDP Header (8 bytes)
    // Swap Source and Destination Ports
    out[20] = queryPacket[ihl + 2]
    out[21] = queryPacket[ihl + 3]
    out[22] = queryPacket[ihl]
    out[23] = queryPacket[ihl + 1]

    val udpLength = 8 + responseDnsLength
    out[24] = ((udpLength ushr 8) and 0xFF).toByte()
    out[25] = (udpLength and 0xFF).toByte()
    out[26] = 0x00.toByte() // Checksum optional for IPv4 UDP
    out[27] = 0x00.toByte()

    // 3. DNS Header (12 bytes)
    val outDnsOffset = 28
    // Transaction ID
    out[outDnsOffset] = queryPacket[dnsOffset]
    out[outDnsOffset + 1] = queryPacket[dnsOffset + 1]
    // Flags: 0x8180 (Response, NoError)
    out[outDnsOffset + 2] = 0x81.toByte()
    out[outDnsOffset + 3] = 0x80.toByte()
    // QDCOUNT = 1
    out[outDnsOffset + 4] = 0x00.toByte()
    out[outDnsOffset + 5] = 0x01.toByte()
    // ANCOUNT = 1
    out[outDnsOffset + 6] = 0x00.toByte()
    out[outDnsOffset + 7] = 0x01.toByte()
    // NSCOUNT = 0, ARCOUNT = 0
    out[outDnsOffset + 8] = 0x00.toByte()
    out[outDnsOffset + 9] = 0x00.toByte()
    out[outDnsOffset + 10] = 0x00.toByte()
    out[outDnsOffset + 11] = 0x00.toByte()

    // Copy Question
    System.arraycopy(queryPacket, dnsOffset + 12, out, outDnsOffset + 12, questionLength)

    // Append Answer Record
    var ansPos = outDnsOffset + 12 + questionLength
    out[ansPos++] = 0xC0.toByte() // Pointer
    out[ansPos++] = 0x0C.toByte() // Offset 12 (QNAME)
    out[ansPos++] = 0x00.toByte() // Type A (1)
    out[ansPos++] = 0x01.toByte()
    out[ansPos++] = 0x00.toByte() // Class IN (1)
    out[ansPos++] = 0x01.toByte()
    out[ansPos++] = 0x00.toByte() // TTL 300
    out[ansPos++] = 0x00.toByte()
    out[ansPos++] = 0x01.toByte()
    out[ansPos++] = 0x2C.toByte()
    out[ansPos++] = 0x00.toByte() // RDLENGTH = 4
    out[ansPos++] = 0x04.toByte()
    out[ansPos++] = 0x00.toByte() // 0.0.0.0
    out[ansPos++] = 0x00.toByte()
    out[ansPos++] = 0x00.toByte()
    out[ansPos++] = 0x00.toByte()

    return out
  }

  private fun computeIpChecksum(buf: ByteArray, offset: Int, length: Int): Int {
    var sum = 0
    var i = offset
    while (i < offset + length) {
      if (i == offset + 10) { // Skip checksum field itself
        i += 2
        continue
      }
      val w = ((buf[i].toInt() and 0xFF) shl 8) or (buf[i + 1].toInt() and 0xFF)
      sum += w
      i += 2
    }
    while (sum ushr 16 != 0) {
      sum = (sum and 0xFFFF) + (sum ushr 16)
    }
    return sum.inv() and 0xFFFF
  }
}

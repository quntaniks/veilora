package com.veilora.vpn

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class DnsPacketFilterTest {

  @Test
  fun testDetectsAdDomains() {
    assertTrue(DnsPacketFilter.isAdDomain("pagead2.googlesyndication.com"))
    assertTrue(DnsPacketFilter.isAdDomain("doubleclick.net"))
    assertTrue(DnsPacketFilter.isAdDomain("sub.doubleclick.net"))
    assertTrue(DnsPacketFilter.isAdDomain("ads.example.com"))
    assertTrue(DnsPacketFilter.isAdDomain("tracker.adnetwork.org"))
    assertTrue(DnsPacketFilter.isAdDomain("adservice.google.com"))

    assertFalse(DnsPacketFilter.isAdDomain("google.com"))
    assertFalse(DnsPacketFilter.isAdDomain("github.com"))
    assertFalse(DnsPacketFilter.isAdDomain("wikipedia.org"))
  }

  @Test
  fun testSynthesizeSinkholeResponse() {
    // Construct a minimal DNS query packet for pagead2.googlesyndication.com
    val queryDns = byteArrayOf(
      0x12, 0x34, // ID
      0x01, 0x00, // Standard query
      0x00, 0x01, // QDCOUNT = 1
      0x00, 0x00, // ANCOUNT = 0
      0x00, 0x00, // NSCOUNT = 0
      0x00, 0x00, // ARCOUNT = 0
      // QNAME: 7 "pagead2" 17 "googlesyndication" 3 "com" 0
      0x07, 'p'.code.toByte(), 'a'.code.toByte(), 'g'.code.toByte(), 'e'.code.toByte(), 'a'.code.toByte(), 'd'.code.toByte(), '2'.code.toByte(),
      0x11, 'g'.code.toByte(), 'o'.code.toByte(), 'o'.code.toByte(), 'g'.code.toByte(), 'l'.code.toByte(), 'e'.code.toByte(), 's'.code.toByte(), 'y'.code.toByte(), 'n'.code.toByte(), 'd'.code.toByte(), 'i'.code.toByte(), 'c'.code.toByte(), 'a'.code.toByte(), 't'.code.toByte(), 'i'.code.toByte(), 'o'.code.toByte(), 'n'.code.toByte(),
      0x03, 'c'.code.toByte(), 'o'.code.toByte(), 'm'.code.toByte(),
      0x00,
      0x00, 0x01, // QTYPE = A (1)
      0x00, 0x01  // QCLASS = IN (1)
    )

    val totalLen = 20 + 8 + queryDns.size
    val packet = ByteArray(totalLen)
    packet[0] = 0x45.toByte() // IPv4, IHL=5
    packet[9] = 17.toByte()   // UDP
    packet[12] = 10; packet[13] = 0; packet[14] = 0; packet[15] = 2 // Src IP 10.0.0.2
    packet[16] = 10; packet[17] = 222.toByte(); packet[18] = 0; packet[19] = 1 // Dest IP 10.222.0.1
    // UDP: src port 54321, dest port 53
    packet[20] = 0xD4.toByte(); packet[21] = 0x31.toByte()
    packet[22] = 0x00; packet[23] = 53
    val udpLen = 8 + queryDns.size
    packet[24] = ((udpLen ushr 8) and 0xFF).toByte()
    packet[25] = (udpLen and 0xFF).toByte()
    System.arraycopy(queryDns, 0, packet, 28, queryDns.size)

    val query = DnsPacketFilter.parseDnsQuery(packet, packet.size)
    assertNotNull(query)
    assertEquals("pagead2.googlesyndication.com", query!!.domain)
    assertTrue(query.isBlocked)

    val response = DnsPacketFilter.createSinkholeResponse(packet, packet.size)
    assertNotNull(response)
    // Verify response addresses and ports swapped
    assertEquals(10.toByte(), response!![12]) // Src IP is 10.222.0.1
    assertEquals(222.toByte(), response[13])
    assertEquals(10.toByte(), response[16]) // Dest IP is 10.0.0.2
    assertEquals(2.toByte(), response[19])
    // Verify UDP dest port is 54321
    assertEquals(0xD4.toByte(), response[22])
    assertEquals(0x31.toByte(), response[23])
  }
}

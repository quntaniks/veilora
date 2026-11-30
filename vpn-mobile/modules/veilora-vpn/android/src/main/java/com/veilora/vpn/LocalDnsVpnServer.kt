package com.veilora.vpn

import android.os.ParcelFileDescriptor
import android.util.Log
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong

/**
 * High-performance local DNS interceptor and sinkhole running on Android VpnService.
 * Intercepts DNS queries on the TUN interface, blocks ad/tracker domains locally,
 * responds immediately with TCP RST for unsupported DoT probes,
 * and relays allowed queries upstream asynchronously through protected sockets.
 */
class LocalDnsVpnServer(
  private val service: VeiloraVpnService,
  private val tunPfd: ParcelFileDescriptor,
  private val upstreamDnsIps: List<String> = listOf("1.1.1.1", "8.8.8.8", "1.0.0.1", "8.8.4.4", "94.140.14.14"),
  private val onBlockStats: (adsBlocked: Long, queriesTotal: Long, lastBlockedDomain: String?, lastCategory: String?) -> Unit,
) {
  companion object {
    private const val TAG = "LocalDnsVpnServer"
    private const val BUFFER_SIZE = 4096
    private const val UPSTREAM_TIMEOUT_MS = 1200
  }

  private val running = AtomicBoolean(false)
  private var workerThread: Thread? = null
  private val adsBlockedCount = AtomicLong(0)
  private val queriesTotalCount = AtomicLong(0)
  private val executor = Executors.newFixedThreadPool(8)

  fun start() {
    if (running.get()) return
    running.set(true)

    val thread = Thread({
      val inStream = FileInputStream(tunPfd.fileDescriptor)
      val outStream = FileOutputStream(tunPfd.fileDescriptor)
      val packetBuffer = ByteArray(BUFFER_SIZE)

      Log.i(TAG, "Local DNS filter started on TUN interface.")

      while (running.get()) {
        try {
          val bytesRead = inStream.read(packetBuffer)
          if (bytesRead <= 0) {
            if (!running.get()) break
            Thread.sleep(10)
            continue
          }

          // 1. Immediately reset TCP connection attempts (e.g. DoT port 853 or TCP DNS)
          // so Android's resolver immediately falls back to plaintext UDP port 53 without hanging
          if (isTcpPacket(packetBuffer, bytesRead)) {
            handleTcpPacket(packetBuffer, bytesRead, outStream)
            continue
          }

          // 2. Parse UDP DNS query
          val query = DnsPacketFilter.parseDnsQuery(packetBuffer, bytesRead)
          if (query == null) {
            continue
          }

          queriesTotalCount.incrementAndGet()

          if (query.isBlocked) {
            val blockedTotal = adsBlockedCount.incrementAndGet()
            val response = DnsPacketFilter.createSinkholeResponse(packetBuffer, bytesRead)
            if (response != null) {
              synchronized(outStream) {
                outStream.write(response)
                outStream.flush()
              }
            }
            onBlockStats(blockedTotal, queriesTotalCount.get(), query.domain, query.category)
          } else {
            // Forward DNS payload to upstream resolver asynchronously so TUN read loop never blocks
            val packetCopy = packetBuffer.copyOf(bytesRead)
            executor.execute {
              forwardUpstreamAndReply(packetCopy, bytesRead, outStream)
            }
          }
        } catch (e: Exception) {
          if (running.get()) {
            Log.d(TAG, "Read loop exception: ${e.message}")
          }
        }
      }

      Log.i(TAG, "Local DNS filter loop exited.")
    }, "veilora-dns-filter")

    workerThread = thread
    thread.start()
  }

  fun stop() {
    running.set(false)
    try {
      workerThread?.interrupt()
    } catch (_: Exception) {}
    workerThread = null
    try {
      executor.shutdownNow()
    } catch (_: Exception) {}
  }

  private fun isTcpPacket(packet: ByteArray, length: Int): Boolean {
    if (length < 40) return false
    val versionAndIhl = packet[0].toInt() and 0xFF
    if ((versionAndIhl ushr 4) != 4) return false
    val protocol = packet[9].toInt() and 0xFF
    return protocol == 6 // TCP
  }

  private fun handleTcpPacket(rawPacket: ByteArray, length: Int, outStream: FileOutputStream) {
    val ihl = (rawPacket[0].toInt() and 0x0F) * 4
    if (length < ihl + 20) return
    val srcPort = ((rawPacket[ihl].toInt() and 0xFF) shl 8) or (rawPacket[ihl + 1].toInt() and 0xFF)
    val dstPort = ((rawPacket[ihl + 2].toInt() and 0xFF) shl 8) or (rawPacket[ihl + 3].toInt() and 0xFF)

    val clientFlags = rawPacket[ihl + 13].toInt() and 0xFF
    if ((clientFlags and 0x04) != 0) {
      // Don't reply to RST
      return
    }

    val clientSeq = ((rawPacket[ihl + 4].toLong() and 0xFF) shl 24) or
      ((rawPacket[ihl + 5].toLong() and 0xFF) shl 16) or
      ((rawPacket[ihl + 6].toLong() and 0xFF) shl 8) or
      (rawPacket[ihl + 7].toLong() and 0xFF)

    val isSyn = (clientFlags and 0x02) != 0
    val ackNum = if (isSyn) (clientSeq + 1) and 0xFFFFFFFFL else clientSeq

    val rstPacket = createTcpRstPacket(
      srcIp = rawPacket.sliceArray(16..19),
      dstIp = rawPacket.sliceArray(12..15),
      srcPort = dstPort,
      dstPort = srcPort,
      ackNum = ackNum,
    )

    try {
      synchronized(outStream) {
        outStream.write(rstPacket)
        outStream.flush()
      }
    } catch (_: Exception) {}
  }

  private fun createTcpRstPacket(
    srcIp: ByteArray,
    dstIp: ByteArray,
    srcPort: Int,
    dstPort: Int,
    ackNum: Long,
  ): ByteArray {
    val totalLength = 40
    val packet = ByteArray(totalLength)

    // IP Header
    packet[0] = 0x45.toByte() // IPv4, IHL = 5
    packet[1] = 0x00
    packet[2] = 0x00
    packet[3] = 40.toByte()
    packet[6] = 0x40.toByte() // Don't fragment
    packet[8] = 64.toByte()   // TTL
    packet[9] = 6.toByte()    // TCP
    System.arraycopy(srcIp, 0, packet, 12, 4)
    System.arraycopy(dstIp, 0, packet, 16, 4)

    // IP Checksum
    var ipSum = 0
    var i = 0
    while (i < 20) {
      if (i != 10) {
        ipSum += ((packet[i].toInt() and 0xFF) shl 8) or (packet[i + 1].toInt() and 0xFF)
      }
      i += 2
    }
    while (ipSum ushr 16 != 0) {
      ipSum = (ipSum and 0xFFFF) + (ipSum ushr 16)
    }
    val ipChecksum = ipSum.inv() and 0xFFFF
    packet[10] = ((ipChecksum ushr 8) and 0xFF).toByte()
    packet[11] = (ipChecksum and 0xFF).toByte()

    // TCP Header
    packet[20] = ((srcPort ushr 8) and 0xFF).toByte()
    packet[21] = (srcPort and 0xFF).toByte()
    packet[22] = ((dstPort ushr 8) and 0xFF).toByte()
    packet[23] = (dstPort and 0xFF).toByte()

    packet[24] = 0 // Seq = 0
    packet[25] = 0
    packet[26] = 0
    packet[27] = 0

    packet[28] = ((ackNum ushr 24) and 0xFF).toByte()
    packet[29] = ((ackNum ushr 16) and 0xFF).toByte()
    packet[30] = ((ackNum ushr 8) and 0xFF).toByte()
    packet[31] = (ackNum and 0xFF).toByte()

    packet[32] = 0x50.toByte() // Data offset = 5 (20 bytes)
    packet[33] = 0x14.toByte() // Flags = RST | ACK

    packet[34] = 0 // Window = 0
    packet[35] = 0

    // Compute TCP Checksum with pseudo-header
    var tcpSum = 0
    tcpSum += ((srcIp[0].toInt() and 0xFF) shl 8) or (srcIp[1].toInt() and 0xFF)
    tcpSum += ((srcIp[2].toInt() and 0xFF) shl 8) or (srcIp[3].toInt() and 0xFF)
    tcpSum += ((dstIp[0].toInt() and 0xFF) shl 8) or (dstIp[1].toInt() and 0xFF)
    tcpSum += ((dstIp[2].toInt() and 0xFF) shl 8) or (dstIp[3].toInt() and 0xFF)
    tcpSum += 6  // Protocol 6
    tcpSum += 20 // TCP Length

    var j = 20
    while (j < 40) {
      if (j != 36) {
        tcpSum += ((packet[j].toInt() and 0xFF) shl 8) or (packet[j + 1].toInt() and 0xFF)
      }
      j += 2
    }
    while (tcpSum ushr 16 != 0) {
      tcpSum = (tcpSum and 0xFFFF) + (tcpSum ushr 16)
    }
    val tcpChecksum = tcpSum.inv() and 0xFFFF
    packet[36] = ((tcpChecksum ushr 8) and 0xFF).toByte()
    packet[37] = (tcpChecksum and 0xFF).toByte()

    return packet
  }

  private fun forwardUpstreamAndReply(
    rawPacket: ByteArray,
    length: Int,
    outStream: FileOutputStream,
  ) {
    val ihl = (rawPacket[0].toInt() and 0x0F) * 4
    val udpOffset = ihl
    val dnsOffset = udpOffset + 8
    val dnsLength = length - dnsOffset
    if (dnsLength < 12) return

    val dnsPayload = ByteArray(dnsLength)
    System.arraycopy(rawPacket, dnsOffset, dnsPayload, 0, dnsLength)
    val clientTxId = ((dnsPayload[0].toInt() and 0xFF) shl 8) or (dnsPayload[1].toInt() and 0xFF)

    for (upstreamIp in upstreamDnsIps) {
      var sock: DatagramSocket? = null
      try {
        val s = DatagramSocket()
        s.soTimeout = UPSTREAM_TIMEOUT_MS
        if (!service.protect(s)) {
          Log.w(TAG, "Failed to protect DatagramSocket for $upstreamIp")
        }
        sock = s

        val destAddr = InetAddress.getByName(upstreamIp)
        val sendPacket = DatagramPacket(dnsPayload, dnsPayload.size, destAddr, 53)
        s.send(sendPacket)

        val recvBuffer = ByteArray(BUFFER_SIZE)
        val recvPacket = DatagramPacket(recvBuffer, recvBuffer.size)
        s.receive(recvPacket)

        if (recvPacket.length >= 12) {
          val respTxId = ((recvPacket.data[recvPacket.offset].toInt() and 0xFF) shl 8) or
            (recvPacket.data[recvPacket.offset + 1].toInt() and 0xFF)
          if (respTxId == clientTxId) {
            // Synthesize IPv4 UDP packet containing upstream reply and write to TUN
            val replyPacket = createIpUdpPacket(
              srcIp = rawPacket.sliceArray(16..19), // Swap IPs
              dstIp = rawPacket.sliceArray(12..15),
              srcPort = ((rawPacket[udpOffset + 2].toInt() and 0xFF) shl 8) or (rawPacket[udpOffset + 3].toInt() and 0xFF),
              dstPort = ((rawPacket[udpOffset].toInt() and 0xFF) shl 8) or (rawPacket[udpOffset + 1].toInt() and 0xFF),
              payload = recvPacket.data,
              payloadOffset = recvPacket.offset,
              payloadLength = recvPacket.length,
            )

            synchronized(outStream) {
              outStream.write(replyPacket)
              outStream.flush()
            }
            return
          }
        }
      } catch (_: Exception) {
        // Fallback to next upstream resolver
      } finally {
        try { sock?.close() } catch (_: Exception) {}
      }
    }
  }

  private fun createIpUdpPacket(
    srcIp: ByteArray,
    dstIp: ByteArray,
    srcPort: Int,
    dstPort: Int,
    payload: ByteArray,
    payloadOffset: Int,
    payloadLength: Int,
  ): ByteArray {
    val totalLength = 20 + 8 + payloadLength
    val packet = ByteArray(totalLength)

    // IP Header
    packet[0] = 0x45.toByte() // IPv4, IHL = 5
    packet[1] = 0x00
    packet[2] = ((totalLength ushr 8) and 0xFF).toByte()
    packet[3] = (totalLength and 0xFF).toByte()
    packet[6] = 0x40.toByte() // Don't fragment
    packet[8] = 64.toByte()   // TTL
    packet[9] = 17.toByte()   // UDP
    System.arraycopy(srcIp, 0, packet, 12, 4)
    System.arraycopy(dstIp, 0, packet, 16, 4)

    // IP Checksum
    var sum = 0
    var i = 0
    while (i < 20) {
      if (i != 10) {
        sum += ((packet[i].toInt() and 0xFF) shl 8) or (packet[i + 1].toInt() and 0xFF)
      }
      i += 2
    }
    while (sum ushr 16 != 0) {
      sum = (sum and 0xFFFF) + (sum ushr 16)
    }
    val ipChecksum = sum.inv() and 0xFFFF
    packet[10] = ((ipChecksum ushr 8) and 0xFF).toByte()
    packet[11] = (ipChecksum and 0xFF).toByte()

    // UDP Header
    packet[20] = ((srcPort ushr 8) and 0xFF).toByte()
    packet[21] = (srcPort and 0xFF).toByte()
    packet[22] = ((dstPort ushr 8) and 0xFF).toByte()
    packet[23] = (dstPort and 0xFF).toByte()
    val udpLen = 8 + payloadLength
    packet[24] = ((udpLen ushr 8) and 0xFF).toByte()
    packet[25] = (udpLen and 0xFF).toByte()
    // packet[26] & 27 = 0x00, 0x00 (optional checksum in IPv4 UDP)

    // Payload
    System.arraycopy(payload, payloadOffset, packet, 28, payloadLength)

    return packet
  }
}

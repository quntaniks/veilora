package com.veilora.vpn

import android.os.ParcelFileDescriptor
import android.util.Log
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong

/**
 * High-performance local DNS interceptor and sinkhole running on Android VpnService.
 * Intercepts DNS queries on the TUN interface, blocks ad/tracker domains locally,
 * and relays allowed queries upstream through a protected socket.
 */
class LocalDnsVpnServer(
  private val service: VeiloraVpnService,
  private val tunPfd: ParcelFileDescriptor,
  private val upstreamDnsIps: List<String> = listOf("94.140.14.14", "1.1.1.1"),
  private val onBlockStats: (adsBlocked: Long, queriesTotal: Long, lastBlockedDomain: String?, lastCategory: String?) -> Unit,
) {
  companion object {
    private const val TAG = "LocalDnsVpnServer"
    private const val BUFFER_SIZE = 4096
  }

  private val running = AtomicBoolean(false)
  private var workerThread: Thread? = null
  private val adsBlockedCount = AtomicLong(0)
  private val queriesTotalCount = AtomicLong(0)
  private var upstreamSocket: DatagramSocket? = null

  fun start() {
    if (running.get()) return
    running.set(true)

    val sock = DatagramSocket()
    sock.soTimeout = 3000
    if (!service.protect(sock)) {
      Log.w(TAG, "Failed to protect upstream DNS DatagramSocket.")
    }
    upstreamSocket = sock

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

          val query = DnsPacketFilter.parseDnsQuery(packetBuffer, bytesRead)
          if (query == null) {
            // Not a supported DNS query or non-IPv4 UDP, ignore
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
            // Forward DNS payload to upstream resolver
            forwardUpstreamAndReply(packetBuffer, bytesRead, outStream)
          }
        } catch (e: Exception) {
          if (running.get()) {
            Log.d(TAG, "Read loop exception: ${e.message}")
          }
        }
      }

      try {
        sock.close()
      } catch (_: Exception) {}
      Log.i(TAG, "Local DNS filter loop exited.")
    }, "veilora-dns-filter")

    workerThread = thread
    thread.start()
  }

  fun stop() {
    running.set(false)
    try {
      upstreamSocket?.close()
    } catch (_: Exception) {}
    try {
      workerThread?.interrupt()
    } catch (_: Exception) {}
    workerThread = null
  }

  private fun forwardUpstreamAndReply(
    rawPacket: ByteArray,
    length: Int,
    outStream: FileOutputStream,
  ) {
    val sock = upstreamSocket ?: return
    val ihl = (rawPacket[0].toInt() and 0x0F) * 4
    val udpOffset = ihl
    val dnsOffset = udpOffset + 8
    val dnsLength = length - dnsOffset
    if (dnsLength <= 0) return

    val dnsPayload = ByteArray(dnsLength)
    System.arraycopy(rawPacket, dnsOffset, dnsPayload, 0, dnsLength)

    for (upstreamIp in upstreamDnsIps) {
      try {
        val destAddr = InetAddress.getByName(upstreamIp)
        val sendPacket = DatagramPacket(dnsPayload, dnsPayload.size, destAddr, 53)
        sock.send(sendPacket)

        val recvBuffer = ByteArray(BUFFER_SIZE)
        val recvPacket = DatagramPacket(recvBuffer, recvBuffer.size)
        sock.receive(recvPacket)

        // Synthesize IPv4 UDP packet containing upstream reply and write to TUN
        val replyPacket = createIpUdpPacket(
          srcIp = rawPacket.sliceArray(16..19), // Original query dest IP (e.g. 10.222.0.1)
          dstIp = rawPacket.sliceArray(12..15), // Original query src IP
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
      } catch (_: IOException) {
        // Try fallback upstream resolver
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

    // Checksum
    var sum = 0
    var i = 0
    while (i < 20) {
      if (i == 10) { i += 2; continue }
      sum += ((packet[i].toInt() and 0xFF) shl 8) or (packet[i + 1].toInt() and 0xFF)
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

    // Payload
    System.arraycopy(payload, payloadOffset, packet, 28, payloadLength)

    return packet
  }
}

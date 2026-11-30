package com.veilora.vpn

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assert.assertEquals
import org.junit.Test
import java.util.Base64

class OvpnProfileSanitizerTest {
  private val validProfile = """
    dev tun
    proto tcp
    remote 219.100.37.57 443
    cipher AES-128-CBC
    data-ciphers AES-128-CBC
    auth SHA1
    resolv-retry infinite
    nobind
    persist-key
    persist-tun
    client
    verb 3
    <ca>
    -----BEGIN CERTIFICATE-----
    MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA
    -----END CERTIFICATE-----
    </ca>
  """.trimIndent()

  @Test
  fun acceptsValidVpnGateProfile() {
    val b64 = Base64.getEncoder().encodeToString(validProfile.toByteArray())
    val sanitized = OvpnProfileSanitizer.sanitizeBase64(b64, "/data/cache/ovpn_mgmt.sock")
    assertEquals("219.100.37.57", sanitized.remoteHost)
    assertEquals(443, sanitized.remotePort)
    assertEquals("tcp-client", sanitized.protocol)
    assertTrue(sanitized.configText.contains("management /data/cache/ovpn_mgmt.sock unix"))
    assertTrue(sanitized.configText.contains("auth-user-pass"))
    assertTrue(sanitized.configText.contains("resolv-retry 10"))
    assertFalse(sanitized.configText.contains("resolv-retry infinite"))
  }

  @Test(expected = IllegalArgumentException::class)
  fun rejectsScriptHooks() {
    val bad = "$validProfile\nup /system/bin/sh -c id\n"
    OvpnProfileSanitizer.sanitizeText(bad, "/tmp/mgmt.sock")
  }

  @Test(expected = IllegalArgumentException::class)
  fun rejectsScriptSecurity() {
    val bad = "$validProfile\nscript-security 2\n"
    OvpnProfileSanitizer.sanitizeText(bad, "/tmp/mgmt.sock")
  }

  @Test(expected = IllegalArgumentException::class)
  fun rejectsManagementHijack() {
    val bad = "$validProfile\nmanagement 127.0.0.1 9999\n"
    OvpnProfileSanitizer.sanitizeText(bad, "/tmp/mgmt.sock")
  }

  @Test(expected = IllegalArgumentException::class)
  fun rejectsTapDevice() {
    val bad = validProfile.replace("dev tun", "dev tap")
    OvpnProfileSanitizer.sanitizeText(bad, "/tmp/mgmt.sock")
  }

  @Test(expected = IllegalArgumentException::class)
  fun rejectsExternalCaFilePath() {
    val bad = "$validProfile\nca /etc/passwd\n"
    OvpnProfileSanitizer.sanitizeText(bad, "/tmp/mgmt.sock")
  }

  @Test(expected = IllegalArgumentException::class)
  fun rejectsAuthUserPassWithFilePath() {
    val bad = "$validProfile\nauth-user-pass /sdcard/creds.txt\n"
    OvpnProfileSanitizer.sanitizeText(bad, "/tmp/mgmt.sock")
  }

  @Test(expected = IllegalArgumentException::class)
  fun rejectsUnknownDirectives() {
    val bad = "$validProfile\nunknown-custom-directive foo\n"
    OvpnProfileSanitizer.sanitizeText(bad, "/tmp/mgmt.sock")
  }
}

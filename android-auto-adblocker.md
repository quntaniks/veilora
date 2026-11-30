# Automated Android Ad-Blocker (Zen-style Local DNS Shield)

## 1. Goal
Provide seamless, one-tap, automated ad- and tracker-blocking on Android within `vpn-mobile` without requiring the user to navigate to Android Wireless Settings or manually configure Private DNS.

## 2. Architecture & Design
On Android, system-wide network interception without root requires `VpnService`. Veilora already provides `VeiloraVpnService`. We will introduce dual-mode operation:

1. **Mode 1: "Blocker Mode" (Local DNS Shield)**
   - Triggered when the user enables blocking from the "Blocker" tab (or toggles Ad-Blocking on).
   - Establishes a local DNS-only `VpnService` interface (`10.222.0.1/32` with DNS set to `10.222.0.1` and route `10.222.0.1/32`).
   - Reads incoming UDP port 53 DNS queries from the TUN interface.
   - Matches queried domain against built-in ad/tracker blocklist rules (e.g. ad networks, tracking telemetry, Google AdSense/Doubleclick, Facebook Pixel, etc.).
   - Sinks blocked queries (replacing with `0.0.0.0` / NXDOMAIN).
   - Forwards allowed queries to upstream encrypted/secure DNS (`1.1.1.1` or `94.140.14.14`) via a protected socket (`service.protect()`) and writes replies back to TUN.
   - Non-DNS traffic (HTTP, streaming, gaming) routes directly through Wi-Fi/Cellular at 100% native hardware speed with 0 ms VPN tunnel overhead.
   - Broadcasts real-time blocking statistics: `adsBlockedCount`, `recentBlockedDomains`.

2. **Mode 2: "Full VPN Mode" (Remote OpenVPN Tunnel + Ad-Blocking DNS)**
   - When the user selects a remote country server (e.g., Japan, US), Veilora runs the full OpenVPN tunnel with ad-blocking DNS (`94.140.14.14` AdGuard DNS resolver) pushed by default, so ads continue to be blocked while the full tunnel is encrypted.

3. **Blocker UI Screen (`blocker.tsx`)**
   - Replaced manual "Open Android Settings" flow with a native one-tap switch:
     - Master Shield toggle ("Protected" / "Blocking Paused").
     - Live statistics: Ads Blocked, Trackers Blocked, Estimated Data Saved.
     - Real-time probe verification indicator.
     - Quick Filter List selection / toggle.

## 3. Files to Create / Modify
1. `vpn-mobile/modules/veilora-vpn/android/src/main/java/com/veilora/vpn/DnsPacketFilter.kt` (New)
   - Lightweight binary parser for IPv4 UDP DNS queries and response synthesis (`0.0.0.0`).
   - Built-in fast Radix/Set lookup for ad and tracker domains.
2. `vpn-mobile/modules/veilora-vpn/android/src/main/java/com/veilora/vpn/LocalDnsVpnServer.kt` (New)
   - Manages the local TUN loop for DNS-only filtering.
   - Listens on `tun0`, resolves allowed queries upstream through protected socket, sinks blocked queries, emits stats.
3. `vpn-mobile/modules/veilora-vpn/android/src/main/java/com/veilora/vpn/VeiloraVpnService.kt` (Update)
   - Supports `ACTION_START_BLOCKER` alongside `ACTION_CONNECT` and `ACTION_DISCONNECT`.
4. `vpn-mobile/modules/veilora-vpn/android/src/main/java/com/veilora/vpn/VeiloraVpnModule.kt` (Update)
   - Exposes `startBlocker()`, `stopBlocker()`, `getBlockerStats()`.
5. `vpn-mobile/modules/veilora-vpn/index.ts` (Update)
   - Exports typed TypeScript interfaces for blocker control and telemetry.
6. `vpn-mobile/context/BlockerContext.tsx` (Update)
   - Coordinates automated blocker lifecycle, persistence in `AsyncStorage`, and live stats.
7. `vpn-mobile/app/(tabs)/blocker.tsx` (Update)
   - Premium, one-tap Zen-style mobile UI with master toggle, animated shield, and live blocking metrics.

## 4. Verification & Testing
- Unit test for `DnsPacketFilter` (DNS packet parsing, domain extraction, answer synthesis).
- Build and verify via `./gradlew.bat :veilora-vpn:testReleaseUnitTest :app:assembleRelease`.
- Deploy to emulator and tap "Enable Blocking".
- Run `adb shell ping -c 3 pagead2.googlesyndication.com` $\to$ resolves to `0.0.0.0` (Blocked!).
- Run `adb shell ping -c 3 8.8.8.8` or `google.com` $\to$ resolves and flows normally.
- Confirm live stats increment on UI.

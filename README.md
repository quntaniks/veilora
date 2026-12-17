<p align="center"><img src="assets/brand/veilora.png" width="96" alt="Veilora ribbon logo" /></p>
<h1 align="center">Veilora</h1>
<p align="center">VPN connections and ad blocking for Windows, Linux and Android.</p>
<p align="center"><a href="#downloads">Downloads</a> · <a href="#interface">Screenshots</a> · <a href="#getting-started">Get started</a> · <a href="docs/VALIDATION.md">Validation</a> · <a href="PRIVACY_POLICY.md">Privacy</a> · <a href="LICENSE">MIT license</a></p>

<p align="center">
  <a href="website/public/screens/overview.png"><img src="website/public/screens/overview.png" width="980" alt="Veilora desktop Overview dashboard with interactive 3D globe, relay list, route preview and Ad Shield controls" /></a>
  <br /><sub>Desktop Overview · Sample relay data</sub>
</p>

Choose a relay, save favorites and see your connection status in Veilora. The desktop app builds on [Zen](https://github.com/irbis-sh/zen-desktop) with Go, Wails and React. It includes a local filtering proxy, a request log and custom rules. Android supports OpenVPN profiles and standalone DNS blocking.

## Downloads

Successful desktop builds on main refresh the rolling Windows and Linux assets. Android production releases are published separately.

| Platform | Architecture | Download |
| --- | --- | --- |
| Windows | AMD64 installer | [Download for Windows x64](https://github.com/quntaniks/veilora/releases/download/latest/Veilora-amd64-installer.exe) |
| Windows | AMD64 portable | [Veilora_windows_amd64.zip](https://github.com/quntaniks/veilora/releases/download/latest/Veilora_windows_amd64.zip) |
| Windows | ARM64 installer | [Download for Windows ARM64](https://github.com/quntaniks/veilora/releases/download/latest/Veilora-arm64-installer.exe) |
| Windows | ARM64 portable | [Veilora_windows_arm64.zip](https://github.com/quntaniks/veilora/releases/download/latest/Veilora_windows_arm64.zip) |
| Linux | AMD64 | [Veilora_linux_amd64.tar.gz](https://github.com/quntaniks/veilora/releases/download/latest/Veilora_linux_amd64.tar.gz) |
| Linux | ARM64 | [Veilora_linux_arm64.tar.gz](https://github.com/quntaniks/veilora/releases/download/latest/Veilora_linux_arm64.tar.gz) |
| Android | Universal (`arm64-v8a`, `armeabi-v7a`, `x86`, `x86_64`) | [Download the signed APK](https://github.com/quntaniks/veilora/releases/download/latest/Veilora-android.apk) |

The rolling Android download mirrors the signed `app.apk` from the newest `android-vX.Y.Z-N` release. That release includes its own SHA256SUMS.txt. The older debug-signed preview has a different signing identity. Back up profiles before migrating, since Android may require removing that preview first.

## Interface

### Desktop

On **Overview**, select a relay and use **Choose origin** to preview the route on the globe. Drag to rotate, scroll to zoom or press <kbd>0</kbd> with the globe focused to reset the view. The arc connects the selected countries and does not show individual network hops.

Open **Filter lists** to enable or disable subscriptions. Use **View log** under Ad Shield to see which requests were blocked.

<p align="center">
  <a href="website/public/screens/network.png"><img src="website/public/screens/network.png" width="980" alt="Veilora desktop VPN tab with Japan connected, searchable relays, latency, speed and favorite controls" /></a>
  <br /><sub>Desktop VPN tab · Sample relay data</sub>
</p>

<p align="center">
  <a href="website/public/screens/filters.png"><img src="website/public/screens/filters.png" width="980" alt="Desktop Filter lists with category tabs, search and individual subscription switches" /></a>
  <br /><sub>Desktop Filter lists</sub>
</p>

### Android

Use **Locations** to find a relay, star a favorite or import an OpenVPN profile. **Map** shows the selected destination and connection controls. **Blocker** manages DNS filter categories and custom entries. Standalone DNS blocking and OpenVPN use the same Android VPN slot, so only one can run at a time.

<p align="center">
  <a href="website/public/screens/servers.png"><img src="website/public/screens/servers.png" width="30%" alt="Android Locations with search, favorites and profile import" /></a>
  &nbsp;
  <a href="website/public/screens/tunnel.png"><img src="website/public/screens/tunnel.png" width="30%" alt="Android Map with Japan selected and the Connect button" /></a>
  &nbsp;
  <a href="website/public/screens/blocker.png"><img src="website/public/screens/blocker.png" width="30%" alt="Android Blocker with DNS statistics, filter categories and a custom blocklist" /></a>
  <br /><sub>Locations · Map · Blocker</sub>
</p>

Screenshots use sample data. Select an image to see it at full size.

## What works—and what is still a prototype

| Area | Implementation and validation |
| --- | --- |
| Desktop application | Windows executable builds and launches; overview, navigation, settings, and both themes inspected. |
| Ad blocking | Local HTTP/HTTPS proxy, filter subscriptions, custom rules, app routing, and request history are implemented. Live filtering has not been verified in this fork. |
| VPN | Standalone Windows builds include OpenVPN, its DLLs, and a signed TAP driver; no existing OpenVPN or SoftEther installation is needed. Windows asks for administrator approval at startup, including sign-in. The optional experimental kill switch applies after bundled OpenVPN connects from the main window, tray or auto-connect and ends on explicit disconnect or app exit. SoftEther remains optional; live connectivity and leak protection remain unverified. |
| Mobile | Standalone Android OpenVPN client (`vpn-mobile/`) using Android `VpnService` and pinned `ics-openvpn` `v0.7.69` (`arm64-v8a`, `armeabi-v7a`, `x86`, `x86_64`), with `.ovpn` profile sanitization, custom tunnel DNS, and optional profile sharing; Standalone DNS blocking and OpenVPN are mutually exclusive. APK packaging, TypeScript checks, and sanitizer unit tests pass; live tunnel establishment and traffic routing remain unverified on a device or emulator. |
| Updates | Windows checks Veilora releases according to your update preferences. Android offers signed APK updates. |

HTTPS filtering requires a locally generated root certificate. Read the [privacy notes](PRIVACY_POLICY.md) and [security notes](SECURITY.md) before enabling it. A successful build is not proof of working VPN protection.

## Finding a VPN server

Desktop and Android builds from this source try the [Veilora relay directory](relay-directory/README.md) first. It groups public VPN Gate profiles by IP address and sorts them by provider score. If the directory is unavailable, desktop falls back to VPN Gate. Android also tries a GitHub-hosted mirror.

The [directory status](https://veilora-relays.relay-directory.workers.dev/health) shows how recently the list was published. A listed relay can still be offline or unreachable from your network. If a connection times out, refresh the list and try a different relay.

## Getting started

Requirements:

- Go **1.26.1+**, as declared in [go.mod](go.mod).
- Node.js **24.14.1+** and npm.
- Wails **v2.13.0**, matching the Go dependency.
- Windows: WebView2. See [platform prerequisites](docs/internal/requirements.md) for other systems.
- Windows standalone builds: Visual Studio 2022 C++ tools, CMake, and Python 3 (build-time only).
- Optional: Go Task and golangci-lint v2 for the repository commands.

```powershell
go install github.com/wailsapp/wails/v2/cmd/wails@v2.13.0
cd frontend
npm ci
cd ..
wails dev
```

Build a Windows executable:

```powershell
git submodule update --init --recursive
powershell -NoProfile -File scripts/build-vpn-source.ps1 -Arch amd64
wails build -skipbindings -tags bundledvpn
# Output: build/bin/Veilora.exe
```

For the NSIS installer, use [build-installer.ps1](build-installer.ps1). Built executables are ignored by Git. Tagged and rolling builds are published by GitHub Actions.

See [bundled VPN details](docs/BUNDLED-VPN.md) for architecture selection, adapter behavior, upstream notices, and headless test limitations. Plain `wails dev` builds continue to use separately installed engines.

### Checks

```powershell
task lint
task test
task build-dev
```

Without Go Task:

```powershell
cd frontend
npm run build
npm run lint
cd ..
go test ./...
golangci-lint run
```

`task test` also enables Go's race detector and requires a supported C toolchain. Current checks and known lint findings are recorded in [VALIDATION.md](docs/VALIDATION.md).

### Mobile (Android)

```powershell
python scripts/prepare-android-vpn-runtime.py
cd vpn-mobile
npm ci
npx tsc --noEmit
npx expo prebuild --platform android --clean --no-install
cd android
./gradlew :veilora-vpn:testReleaseUnitTest :app:assembleRelease
cd ../..
python scripts/verify-android-apk.py vpn-mobile/android/app/build/outputs/apk/release/app-release.apk
```

Requires JDK 17+ and Android SDK (API 24–36). Without release keystore secrets, `:app:assembleRelease` signs with the local debug keystore. `vpn-mobile/app.json` and [withVeiloraVpn.js](vpn-mobile/plugins/withVeiloraVpn.js) keep native configuration reproducible across `expo prebuild --clean`.

## Repository map

| Path | Purpose |
| --- | --- |
| `main.go`, `internal/` | Native app, filtering, configuration, VPN engines and platform integration |
| `frontend/` | React desktop interface and Wails bindings |
| `vpn-mobile/` | Expo React Native app and standalone Android OpenVPN module |
| [`relay-directory/`](relay-directory/README.md) | Cloudflare Worker, server list API, deployment and troubleshooting |
| `assets/brand/` | Logo source and generation provenance |
| `scripts/export-brand.ps1` | Reproducible PNG/ICO exports from the logo source |
| `docs/` | Development notes and validation limits |

Veilora stores application data separately from Zen. Existing Zen settings are not automatically migrated. The upstream Go module path and filter-provider names remain for compatibility and attribution.

## Attribution and license

Veilora is a fork maintained in [quntaniks/veilora](https://github.com/quntaniks/veilora). Original Zen contributions and historical release notes remain credited. See [CHANGELOG.md](CHANGELOG.md), [LICENSE](LICENSE), and [COPYING.md](COPYING.md). This fork does not claim upstream signing, sponsorship, release infrastructure, or support guarantees.

## CI and release setup

The Windows rolling channel compares workflow build numbers. Stable installs use published semantic versions. Choosing the rolling installer switches channels. Automatic downloads verify SHA-256 and installation still requires confirmation. Windows signing depends on SignPath configuration.

Changes to the mobile app, Android scripts or Android workflow on main automatically publish signed builds. Pull requests produce preview artifacts only. Configure ANDROID_KEYSTORE_BASE64 with the persistent keystore, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS and ANDROID_KEY_PASSWORD as GitHub Actions secrets. Keep a secure backup of the original key. The production workflow checks the public certificate SHA-256 fingerprint against the pinned Veilora identity. To publish manually, dispatch the Android workflow on main with the production profile. Keep the tag and asset names unchanged. The updater compares the release build number against the installed version code.

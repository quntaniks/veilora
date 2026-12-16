# Veilora privacy notes

Last updated: December 16, 2026.

These notes describe the code in this repository and its current limitations. Veilora is a fork of Zen; upstream service policies and infrastructure commitments do not automatically apply to it.

## Local data

The desktop app stores configuration, filter data, and diagnostic logs locally. Its request-history interface can show blocked requests. HTTPS filtering uses a locally generated certificate and private key to inspect traffic routed through its proxy. Review logs and debug exports before sharing them: VPN endpoints and other operational details may be present.

Android stores preferences, selected and custom VPN profiles, and a relay cache locally in AsyncStorage. Treat profiles as sensitive. The native DNS filter maintains counters and recent blocked domains. Sharing a profile sends its contents to the chosen app.

## Network requests

- Filter subscriptions contact their configured providers to download rules.
- VPN server discovery contacts VPNGate. Connecting through a VPN involves the selected third-party operator and your installed VPN client.
- Android requests relay profiles from VPNGate and a GitHub-hosted mirror. Latency checks contact relays. Standalone DNS filtering forwards allowed queries to upstream resolvers including Cloudflare, Google and AdGuard. Switching to this mode stops the VPN tunnel.
- DNS protection code can change system DNS when enabled. The configured resolver receives DNS queries according to system routing.
- Repository/help links open external sites. Those sites and service providers can receive ordinary connection metadata, including your IP address.
- Update checks contact GitHub. Android checks at startup and resume with a twelve-hour interval after successful checks. Desktop automatic downloads can be turned off in settings.

## Your controls

The app provides controls to stop filtering, disconnect its VPN integration, manage filters and exceptions, export diagnostic data, and uninstall its root CA. Back up settings you want to keep before manually removing application data.

No independent privacy audit or end-to-end protection verification is claimed. Read [SECURITY.md](SECURITY.md) and [VALIDATION.md](docs/VALIDATION.md) for current limits.

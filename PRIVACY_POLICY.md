# Veilora privacy notes

Last updated: December 17, 2026.

These notes describe the code in this repository and its current limitations. Veilora is a fork of Zen; upstream service policies and infrastructure commitments do not automatically apply to it.

## Local data

The desktop app stores configuration, filter data, and diagnostic logs locally. Its request-history interface can show blocked requests. HTTPS filtering uses a locally generated certificate and private key to inspect traffic routed through its proxy. Review logs and debug exports before sharing them: VPN endpoints and other operational details may be present.

Android stores preferences, selected and custom VPN profiles, and a relay cache locally in AsyncStorage. Treat profiles as sensitive. The native DNS filter maintains counters and recent blocked domains. Sharing a profile sends its contents to the chosen app.

## Network requests

- The desktop map lets you select a starting country manually. Choosing **Detect via ipapi.co** sends your IP address to ipapi.co for a country estimate. The map keeps the country code in session storage. The route is an illustration.

- While disconnected, the Android map estimates your starting country from your public IP using ipwho.is, with ipapi.co as a fallback. These services receive your IP address. The map keeps the country in memory and does not request GPS access. The line illustrates the two countries, not the physical path of your traffic.

- Filter subscriptions contact their configured providers to download rules.
- By default, desktop and Android request the public [relay directory](relay-directory/README.md) through Cloudflare. Cloudflare can receive your IP address and ordinary request metadata. The directory request downloads the list without sending your chosen country, favorites or custom profiles. The Worker stores the public list, refresh timestamps and refresh status in Cloudflare KV. It can fetch a GitHub-hosted mirror on its own schedule if VPN Gate fails, without forwarding client requests.
- If the directory is unavailable or disabled, both apps can contact VPN Gate directly. Android can also contact a GitHub-hosted mirror. Latency checks contact individual relays. Connecting sends VPN traffic through the selected third-party operator. The directory itself does not carry tunnel traffic.
- Android standalone DNS filtering forwards allowed queries to upstream resolvers including Cloudflare, Google and AdGuard. Switching to this mode stops the VPN tunnel.
- Opening the optional Android YouTube viewer contacts YouTube and its content providers. They can receive your IP address, searches and viewing activity. Android WebView can store first-party cookies and site data locally. The viewer filters some ad requests locally and does not modify the separate YouTube app.
- DNS protection code can change system DNS when enabled. The configured resolver receives DNS queries according to system routing.
- Repository/help links open external sites. Those sites and service providers can receive ordinary connection metadata, including your IP address.
- Update checks contact GitHub. Android checks at startup and resume with a twelve-hour interval after successful checks. Desktop automatic downloads can be turned off in settings.

## Your controls

The app provides controls to stop filtering, disconnect its VPN integration, manage filters and exceptions, export diagnostic data, and uninstall its root CA. Back up settings you want to keep before manually removing application data.

No independent privacy audit or end-to-end protection verification is claimed. Read [SECURITY.md](SECURITY.md) and [VALIDATION.md](docs/VALIDATION.md) for current limits.

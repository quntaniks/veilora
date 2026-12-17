# Veilora relay directory

Veilora uses a Cloudflare Worker to prepare one shared server list for desktop and Android.
Each app downloads the list over HTTPS and connects directly to the relay the user selects.
See [privacy notes](../PRIVACY_POLICY.md) for the services contacted during discovery.

**A fresh directory does not guarantee a working VPN.** The Worker checks profile structure.
It never opens a tunnel, authenticates to a relay, measures throughput or checks the exit IP.

## Check the public service

| GET endpoint | Response |
| --- | --- |
| [`/health`](https://veilora-relays.relay-directory.workers.dev/health) | JSON with the latest snapshot's age and profile count |
| [`/v1/servers.csv`](https://veilora-relays.relay-directory.workers.dev/v1/servers.csv) | UTF-8 VPN Gate CSV with full Base64-encoded OpenVPN profiles |

Both endpoints are public and read-only. The following PowerShell check downloads the
snapshot and counts its data rows without running any profile.

```powershell
$base = 'https://veilora-relays.relay-directory.workers.dev'
$health = Invoke-RestMethod "$base/health"
$health
[DateTimeOffset]::FromUnixTimeMilliseconds($health.updated).UtcDateTime
$csv = (Invoke-WebRequest "$base/v1/servers.csv" -UseBasicParsing).Content
if ($csv -is [byte[]]) { $csv = [Text.Encoding]::UTF8.GetString($csv) }
($csv -split '\r?\n' | Where-Object { $_ -match '^[^*#\s]' } | Measure-Object).Count
```

- `updated` is the snapshot time in Unix milliseconds. `age` is elapsed seconds.
  `via` identifies a direct refresh, mirror fallback or manual seed. After one hour,
  `stale` becomes true and the CSV response includes `X-Directory-Stale: true`.
- `count` is the number of unique accepted IPs. `source` is `provider-reported`.
- The CSV can be cached for up to five minutes, bounded by the snapshot's remaining lifetime.
  Health and CSV counts may differ briefly across a refresh.
- Both endpoints return 503 when the snapshot is missing, expired or has an invalid age.
  Unknown paths return 404. Other methods on known paths return 405.

## How refresh works

1. The [schedule](wrangler.jsonc) runs every 15 minutes at minutes 00, 15, 30 and 45 UTC.
   Public requests only read KV. They cannot start a refresh.
2. The [Worker](worker.mjs) fetches the [official VPN Gate feed](https://www.vpngate.net/api/iphone/)
   with a 25-second timeout. It rejects redirects and retries once if no profiles pass validation.
   If both attempts fail, it checks the [Android mirror](https://github.com/GeorgeXie2333/vpngate-list-mirror).
   The file must match the commit and SHA-256 in the mirror index and be under one hour old.
   The checksum checks consistency with that index. The mirror is a separate trust source.
3. It checks the 15-field header, hostname, score, country code, IPv4 address and profile encoding.
   The profile must include client, tunnel and CA markers, plus a matching remote IP and valid port.
   The parser splits on commas and newlines, so quoted commas or multiline fields can cause a row to be skipped.
4. The first accepted row for each IP wins. The Worker removes free-form messages,
   sorts by descending provider score and saves a nonempty snapshot in KV for up to six hours.
   Mirror snapshots retain their original timestamp and cannot replace a newer snapshot.
   A failed refresh does not extend the previous snapshot's expiry. Check the KV metadata
   for `failures` on mirror snapshots or on `last-failure` if all sources failed.

The official feed is the primary source. To add up to two compatible feeds, configure
`vars.EXTRA_FEEDS` as an array of trusted, authorized HTTPS URLs in the Worker configuration.
Use the same header and field order as the official feed. A mirror can repeat the same IPs.
Review profile provenance before enabling a source. **Never publish private profiles or credentials.**

## Client behavior

| Client | Directory failure | Device work |
| --- | --- | --- |
| [Desktop](../internal/vpngate/client.go) | Falls back to the official VPN Gate feed | Caches results for 10 minutes. [Background latency checks](../internal/app/vpn.go) cover up to five entries per list request. |
| [Android](../vpn-mobile/context/VPNContext.tsx) | Tries VPN Gate and the GitHub mirror, retains saved locations if refresh fails | Checks up to three relays on refresh and up to three unmeasured relays per country selection while disconnected. |

Both clients give the Worker eight seconds before falling back. They download full profiles with the list.
The request limits above apply to latency checks. They do not cap the number of displayed servers.

To use a different directory, set the full HTTPS URL including `/v1/servers.csv` before building.
The default is the public CSV linked above.

- **Go** — append `-X github.com/irbis-sh/zen-desktop/internal/vpngate.DirectoryURL=URL` to the existing linker flags.
- **Expo** — set `EXPO_PUBLIC_RELAY_DIRECTORY_URL` before bundling. This value is public.

Explicitly set the override to an empty string to bypass the Worker. Omitting the override
uses the default. Changes to these values require a new client build. Deploying the Worker
alone does not update installed apps.

## Test and deploy

Run these checks from the repository root with Go, Node 24+ and Wrangler 4.

```sh
go test ./internal/vpngate ./internal/app
node --test relay-directory/worker.test.mjs vpn-mobile/tests/directory.test.mjs
cd relay-directory
npx wrangler@4 deploy --dry-run
```

The checked-in KV ID belongs to the Veilora deployment. For a separate installation,
choose a new Worker name, remove the namespace's `id` from your configuration, and keep
the binding name `RELAYS`. Record the newly provisioned ID for future deployments.
For an existing deployment, confirm the target account and reuse its namespace.

```sh
npx wrangler@4 login --device
npx wrangler@4 whoami
npx wrangler@4 deploy
npx wrangler@4 kv key list --binding RELAYS --remote
```

Use the hostname printed by Wrangler for your checks. The first snapshot may take a full
schedule interval. To confirm automatic refresh, record `updated` and check it again after
the next scheduled run. It should advance even if the number of profiles stays the same.
A manually seeded snapshot can return HTTP 200 before any scheduled refresh succeeds.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| No snapshot after deployment | Check the deployed cron trigger, the account and the `RELAYS` binding. Look for `last-run` metadata in the remote KV listing. |
| Snapshot gets older across refresh intervals | Compare `last-run.startedAt`, `last-failure.failedAt` and `directory-v1.updated` in KV metadata. A failure marker can outlive a later success. Check Worker logs, upstream availability, CPU limits and KV quotas. |
| HTTP 503 | The apps can still try their original sources. Check for an empty feed, a changed header, an upstream timeout or an oversized snapshot. |
| HTTPS fails after creating a hostname | Confirm the exact workers.dev URL and retry after DNS and certificate provisioning. Keep TLS validation enabled. |
| Relay appears but connection times out | Refresh the list and try another relay. Check local VPN permissions, adapter readiness and network restrictions separately. |

For rollback, redeploy the last working Worker version with the same KV binding.
Check both public endpoints again and confirm the next scheduled write.

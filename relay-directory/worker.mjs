const PRIMARY = 'https://www.vpngate.net/api/iphone/';
const HEADER =
  '#HostName,IP,Score,Ping,Speed,CountryLong,CountryShort,NumVpnSessions,Uptime,TotalUsers,TotalTraffic,LogType,Operator,Message,OpenVPN_ConfigData_Base64';
const KEY = 'directory-v1';
const SEEN_KEY = 'pool-seen-v1';
const MAX_BYTES = 8_000_000;
const TTL = 6 * 3600;
const POOL_TTL_MS = 2 * 3600 * 1000;
const MAX_POOL_SERVERS = 250;
const MIRROR = 'https://raw.githubusercontent.com/GeorgeXie2333/vpngate-list-mirror';

// The directory is provider-reported. It does not attest tunnel reachability.
export function combine(feeds) {
  const rows = new Map();
  for (const text of feeds) {
    const lines = text.split('\n').map((line) => line.trimEnd());
    if (!lines.some((line) => line === HEADER)) continue;
    for (const line of lines) {
      if (!line || line.startsWith('*') || line.startsWith('#')) continue;
      const fields = line.split(',');
      if (fields.length !== 15) continue;
      const [host, ip, score, , , , country] = fields;
      if (
        rows.has(ip) ||
        !/^[\w.-]{1,128}$/.test(host) ||
        !/^[A-Z]{2}$/.test(country) ||
        !/^\d{1,15}$/.test(score) ||
        !/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)
      )
        continue;
      const octets = ip.split('.').map(Number);
      const [a, b] = octets;
      if (
        octets.join('.') !== ip ||
        octets.some((n) => n > 255) ||
        [0, 10, 127].includes(a) ||
        a >= 224 ||
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168) ||
        (a === 100 && b >= 64 && b <= 127)
      )
        continue;
      const encoded = fields[14];
      if (!encoded || encoded.length > 65536 || encoded.length % 4) continue;
      let profile;
      try {
        profile = atob(encoded);
      } catch {
        continue;
      }
      const remote = profile.match(/^remote\s+([\d.]+)\s+(\d{1,5})\b/im);
      if (
        !remote ||
        remote[1] !== ip ||
        +remote[2] < 1 ||
        +remote[2] > 65535 ||
        !/^client\s*$/im.test(profile) ||
        !/^dev\s+tun\s*$/im.test(profile) ||
        !/^<ca>/im.test(profile)
      )
        continue;
      // Do not forward free-form messages. Quote operator names for both CSV readers.
      fields[12] = '"' + fields[12].replaceAll('"', '""') + '"';
      fields[13] = '';
      rows.set(ip, { score: Number(score), row: fields.join(',') });
    }
  }
  if (!rows.size) throw new Error('No usable relay profiles');
  const sorted = [...rows.values()].sort((a, b) => b.score - a.score).slice(0, MAX_POOL_SERVERS);
  const csv = ['*vpn_servers', HEADER, ...sorted.map((s) => s.row), '*', ''].join('\n');
  if (csv.length > MAX_BYTES) throw new Error('Directory too large');
  return { csv, count: sorted.length, ips: [...rows.keys()] };
}

function parseSnapshotRows(csvText) {
  const byIp = new Map();
  if (typeof csvText !== 'string') return byIp;
  for (const line of csvText.split('\n')) {
    const trimmed = line.trimEnd();
    if (!trimmed || trimmed.startsWith('*') || trimmed.startsWith('#')) continue;
    const fields = trimmed.split(',');
    if (fields.length !== 15) continue;
    const ip = fields[1];
    const score = Number(fields[2]);
    if (ip && Number.isFinite(score)) {
      byIp.set(ip, { score, row: trimmed });
    }
  }
  return byIp;
}

async function mergeRollingPool(env, snapshot, now) {
  const seen = {};
  for (const ip of snapshot.ips) seen[ip] = now;
  if (typeof env.RELAYS.getWithMetadata !== 'function') {
    return { ...snapshot, seen };
  }
  try {
    const [prevDir, prevSeenRaw] = await Promise.all([
      env.RELAYS.getWithMetadata(KEY, 'text'),
      typeof env.RELAYS.get === 'function' ? env.RELAYS.get(SEEN_KEY, 'json') : Promise.resolve(null),
    ]);
    const prevRows = parseSnapshotRows(prevDir?.value);
    const prevUpdated = Number(prevDir?.metadata?.updated) || 0;
    const prevSeen = prevSeenRaw && typeof prevSeenRaw === 'object' ? prevSeenRaw : {};
    const freshRows = parseSnapshotRows(snapshot.csv);
    const merged = new Map(freshRows);

    for (const [ip, entry] of prevRows) {
      if (merged.has(ip)) continue;
      const lastSeen = Number(prevSeen[ip]) || prevUpdated;
      if (lastSeen > 0 && now - lastSeen < POOL_TTL_MS) {
        merged.set(ip, entry);
        seen[ip] = lastSeen;
      }
    }

    const sorted = [...merged.values()].sort((a, b) => b.score - a.score).slice(0, MAX_POOL_SERVERS);
    const csv = ['*vpn_servers', HEADER, ...sorted.map((s) => s.row), '*', ''].join('\n');
    if (csv.length <= MAX_BYTES && sorted.length > 0) {
      const keptIps = new Set(sorted.map((s) => s.row.split(',')[1]));
      for (const ip of Object.keys(seen)) {
        if (!keptIps.has(ip)) delete seen[ip];
      }
      return { csv, count: sorted.length, seen };
    }
  } catch {
    // Fall back to the fresh snapshot if reading the previous pool fails.
  }
  return { ...snapshot, seen };
}

async function readFeed(url, expectedHash) {
  if (new URL(url).protocol !== 'https:') throw new Error('HTTPS required');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    const res = await fetch(url, { redirect: 'manual', signal: controller.signal });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    if (Number(res.headers.get('Content-Length')) > MAX_BYTES) throw new Error('Oversized feed');
    const bytes = await res.arrayBuffer();
    if (bytes.byteLength > MAX_BYTES) throw new Error('Oversized feed');
    if (expectedHash) {
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
      if (Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('') !== expectedHash)
        throw new Error('Mirror checksum mismatch');
    }
    return new TextDecoder().decode(bytes);
  } catch (error) {
    if (controller.signal.aborted) throw new Error('Timeout');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function reason(error) {
  const message = error?.message;
  return typeof message === 'string' &&
    /^(HTTP \d{3}|Timeout|Oversized feed|No usable relay profiles|Mirror checksum mismatch|Invalid mirror index)$/.test(
      message,
    )
    ? message
    : 'Fetch or processing error';
}

async function mirrorSnapshot() {
  const index = JSON.parse(await readFeed(MIRROR + '/main/latest.json'));
  const updated = Date.parse(index.fetched_at);
  const age = Date.now() - updated;
  const hash = index.files?.['data/vpngate.csv']?.sha256;
  if (
    index.schema_version !== 1 ||
    !/^[a-f0-9]{40}$/.test(index.data_commit) ||
    !/^[a-f0-9]{64}$/.test(hash) ||
    !Number.isFinite(age) ||
    age < -300000 ||
    age >= 3600000
  )
    throw new Error('Invalid mirror index');
  const raw = await readFeed(MIRROR + '/' + index.data_commit + '/data/vpngate.csv', hash);
  return { ...combine([raw]), updated: Math.min(updated, Date.now()) };
}

export async function refresh(env) {
  // Only deployment-controlled VPN Gate-compatible sources. Never accept a URL from a request.
  const feeds = [PRIMARY, ...(env.EXTRA_FEEDS || [])].slice(0, 3);
  const failures = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    const results = await Promise.allSettled(feeds.map((url) => readFeed(url)));
    const inputs = results.filter((r) => r.status === 'fulfilled').map((r) => r.value);
    let snapshot;
    try {
      snapshot = combine(inputs);
    } catch (error) {
      failures.push(reason(inputs.length ? error : results[0].reason));
      continue;
    }
    const now = Date.now();
    const pooled = await mergeRollingPool(env, snapshot, now);
    await env.RELAYS.put(KEY, pooled.csv, {
      expirationTtl: TTL,
      metadata: { updated: now, count: pooled.count, via: 'direct' },
    });
    if (typeof env.RELAYS.get === 'function') {
      await env.RELAYS.put(SEEN_KEY, JSON.stringify(pooled.seen), { expirationTtl: TTL });
    }
    return;
  }
  let fallback;
  try {
    fallback = await mirrorSnapshot();
  } catch (error) {
    throw Object.assign(new Error('All directory sources failed'), {
      failures: [...failures, reason(error)],
    });
  }
  const { metadata } = await env.RELAYS.getWithMetadata(KEY, 'stream');
  if (metadata?.updated >= fallback.updated) return;
  await env.RELAYS.put(KEY, fallback.csv, {
    expirationTtl: TTL - Math.ceil((Date.now() - fallback.updated) / 1000),
    metadata: { updated: fallback.updated, count: fallback.count, via: 'mirror', failures },
  });
}

export default {
  async scheduled(_event, env) {
    await env.RELAYS.put('last-run', 'started', {
      expirationTtl: TTL,
      metadata: { startedAt: Date.now() },
    });
    try {
      await refresh(env);
    } catch (error) {
      // Keep the last usable snapshot, and record failure separately for operators.
      await env.RELAYS.put('last-failure', String(Date.now()), {
        expirationTtl: TTL,
        metadata: { failedAt: Date.now(), failures: error.failures || [reason(error)] },
      });
      throw error;
    }
  },
  async fetch(req, env) {
    const path = new URL(req.url).pathname;
    if (path !== '/v1/servers.csv' && path !== '/health') return new Response(null, { status: 404 });
    if (req.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET' } });
    const { value, metadata } = await env.RELAYS.getWithMetadata(KEY, 'stream');
    const age = Math.floor((Date.now() - metadata?.updated) / 1000);
    if (!value || !(age >= 0 && age < TTL)) return new Response('Directory unavailable', { status: 503 });
    const stale = age >= 3600;
    if (path === '/health')
      return Response.json({
        updated: metadata.updated,
        count: metadata.count,
        via: metadata.via || 'seed',
        age,
        stale,
        source: 'provider-reported',
      });
    return new Response(value, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'X-Directory-Stale': String(stale),
        'Cache-Control': 'public, max-age=' + Math.min(300, TTL - age),
        'X-Content-Type-Options': 'nosniff',
      },
    });
  },
};

import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { combine, refresh } from './worker.mjs';
const header =
  '#HostName,IP,Score,Ping,Speed,CountryLong,CountryShort,NumVpnSessions,Uptime,TotalUsers,TotalTraffic,LogType,Operator,Message,OpenVPN_ConfigData_Base64';
function row(ip, score = 1) {
  const config = btoa('client\ndev tun\nremote ' + ip + ' 443\n<ca>\ntest\n</ca>\n');
  return 'relay,' + ip + ',' + score + ',0,100,Japan,JP,3,100,1,1,none,operator,message,' + config;
}
test('deduplication, ranking, invalid profile and private address rejection', () => {
  const result = combine([
    header + '\n' + row('192.0.2.1') + '\n' + row('10.0.0.1'),
    header + '\n' + row('192.0.2.2', 2) + '\n' + row('192.0.2.1', 9),
  ]);
  assert.equal(result.count, 2);
  assert.match(result.csv.split('\n')[2], /192\.0\.2\.2,2,/);
  assert.throws(() => combine([header + '\n' + row('192.0.2.1').replace('192.0.2.1', '192.0.2.2')]));
});
test('scheduled refresh records failure and keeps the last directory', async (t) => {
  const writes = new Map();
  const env = { RELAYS: { put: async (k, v) => writes.set(k, v) } };
  const feed = t.mock.method(
    globalThis,
    'fetch',
    async () => new Response(header + '\r\n' + row('192.0.2.1')),
  );
  await worker.scheduled({}, env);
  const snapshot = writes.get('directory-v1');
  assert.ok(snapshot.includes('192.0.2.1'));
  feed.mock.mockImplementation(async () => new Response('busy', { status: 503 }));
  await assert.rejects(worker.scheduled({}, env));
  assert.ok(writes.has('last-run') && writes.has('last-failure'));
  assert.equal(writes.get('directory-v1'), snapshot);
});
test('failed refresh preserves previous snapshot; expired results are not served', async (t) => {
  let state = {};
  const env = {
    RELAYS: {
      async put(key, value, { metadata }) {
        state = { value, metadata };
      },
      async getWithMetadata() {
        return state;
      },
    },
  };
  const get = (path) => worker.fetch(new Request('https://example.org/' + path), env);
  assert.equal((await get('health')).status, 503);
  const fetch = t.mock.method(
    globalThis,
    'fetch',
    async () => new Response(header + '\n' + row('192.0.2.1')),
  );
  await refresh(env);
  fetch.mock.mockImplementation(async () => new Response('outage', { status: 503 }));
  await assert.rejects(refresh(env));
  assert.match(await (await get('v1/servers.csv')).text(), /192\.0\.2\.1/);
  assert.equal((await (await get('health')).json()).count, 1);
  state.metadata.updated -= 3601000;
  assert.equal((await (await get('health')).json()).stale, true);
  assert.equal((await get('v1/servers.csv')).headers.get('X-Directory-Stale'), 'true');
  state.metadata.updated -= 5 * 3600000;
  assert.equal((await get('v1/servers.csv')).status, 503);
  assert.equal((await get('admin')).status, 404);
});

test('primary retries once and then recovers without a mirror', async (t) => {
  let calls = 0;
  const put = t.mock.fn();
  t.mock.method(globalThis, 'fetch', async () =>
    ++calls === 1 ? new Response('', { status: 502 }) : new Response(header + '\n' + row('192.0.2.2')),
  );
  await refresh({ RELAYS: { put } });
  assert.equal(calls, 2);
  assert.equal(put.mock.calls[0].arguments[2].metadata.via, 'direct');
});

test('verify mirror, keep source age and never overwrite a newer directory', async (t) => {
  const csv = header + '\n' + row('192.0.2.3');
  const updated = Date.now() - 600000;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(csv));
  const file = { sha256: Buffer.from(digest).toString('hex') };
  const index = {
    schema_version: 1,
    data_commit: 'a'.repeat(40),
    fetched_at: new Date(updated).toISOString(),
    files: { 'data/vpngate.csv': file },
  };
  let metadata;
  const put = t.mock.fn(async (key, value, opts) => {
    metadata = opts.metadata;
  });
  const env = { RELAYS: { put, getWithMetadata: async () => ({ metadata }) } };
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (url.endsWith('latest.json')) return Response.json(index);
    if (url.endsWith('vpngate.csv')) return new Response(csv);
    return new Response('outage', { status: 503 });
  });
  await refresh(env);
  assert.equal(metadata.updated, updated);
  assert.equal(metadata.via, 'mirror');
  assert.deepEqual(metadata.failures, ['HTTP 503', 'HTTP 503']);
  metadata.updated = Date.now();
  await refresh(env);
  file.sha256 = '0'.repeat(64);
  await assert.rejects(refresh(env), (e) => e.failures[2] === 'Mirror checksum mismatch');
  index.fetched_at = new Date(updated - 3600000).toISOString();
  await assert.rejects(refresh(env), (e) => e.failures[2] === 'Invalid mirror index');
  assert.equal(put.mock.callCount(), 1);
});

test('rolling pool accumulates recent relays across refreshes and prunes expired entries', async (t) => {
  const store = new Map();
  const env = {
    RELAYS: {
      async put(key, value, opts) {
        store.set(key, { value, metadata: opts?.metadata });
      },
      async get(key, type) {
        const entry = store.get(key);
        if (!entry) return null;
        return type === 'json' ? JSON.parse(entry.value) : entry.value;
      },
      async getWithMetadata(key) {
        return store.get(key) || { value: null, metadata: null };
      },
    },
  };
  let run = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    run++;
    if (run === 1) return new Response(header + '\n' + row('192.0.2.10', 5));
    return new Response(header + '\n' + row('192.0.2.11', 10));
  });
  await refresh(env);
  await refresh(env);
  const combined = store.get('directory-v1');
  assert.equal(combined.metadata.count, 2);
  assert.match(combined.value, /192\.0\.2\.10/);
  assert.match(combined.value, /192\.0\.2\.11/);

  // Expire 192.0.2.10 beyond 2 hours and verify it is pruned on next refresh.
  const seen = JSON.parse(store.get('pool-seen-v1').value);
  seen['192.0.2.10'] = Date.now() - 3 * 3600 * 1000;
  store.set('pool-seen-v1', { value: JSON.stringify(seen) });
  await refresh(env);
  const pruned = store.get('directory-v1');
  assert.equal(pruned.metadata.count, 1);
  assert.doesNotMatch(pruned.value, /192\.0\.2\.10/);
  assert.match(pruned.value, /192\.0\.2\.11/);
});

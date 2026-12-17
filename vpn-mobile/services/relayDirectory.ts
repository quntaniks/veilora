// VPN Gate uses 15 CSV fields with free-form operator and message columns.
// Only a quote at the start of a field opens a quoted string.
function* records(text: string) {
  let row: string[] = [];
  let value = "";
  let quoted = false;
  for (let i = 0; i <= text.length; i++) {
    const c = text[i] ?? "\n";
    if (quoted) {
      if (c !== '"') value += c;
      else if (text[i + 1] === '"') { value += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && !value) {
      quoted = true;
    } else if (c === "," || c === "\n") {
      row.push(value.trim());
      value = "";
      if (c === "\n") {
        yield row;
        row = [];
      }
    } else if (c !== "\r") value += c;
  }
}

export function parseDirectory(text: string) {
  const servers = [];
  for (const cols of records(text)) {
    if (cols.length !== 15 || !cols[0] || /^[*#]/.test(cols[0])) continue;
    const ip = cols[1];
    const countryShort = cols[6].toUpperCase();
    if (!ip || !/^[A-Z]{2}$/.test(countryShort) || !/^[A-Za-z0-9+/]+={0,2}$/.test(cols[14])) continue;
    servers.push({
      id: ip, ip, hostName: cols[0], countryLong: cols[5], countryShort,
      ping: 0, speedMbps: Math.round((Number(cols[4]) || 0) / 1_000_000),
      sessions: Number(cols[7]) || 0, operator: cols[12] || "VPNGATE",
      score: Number(cols[2]) || 0, ovpnConfigBase64: cols[14],
    });
  }
  return servers;
}

type Directory = ReturnType<typeof parseDirectory>;

export async function loadPreferredDirectory(
  preferred: (() => Promise<string>) | undefined,
  fallback: () => Promise<string>[],
  publish: (rows: Directory) => void,
) {
  if (preferred) {
    const rows = parseDirectory(await preferred().catch(() => ""));
    if (rows.length) {
      publish(rows);
      return;
    }
  }
  await loadDirectories(fallback(), publish);
}

// Render each usable result immediately. On duplicate IPs prefer the primary
// directory regardless of completion order.
export async function loadDirectories(feeds: Promise<string>[], publish: (rows: Directory) => void) {
  const results: Directory[] = [];
  await Promise.all(feeds.map(async (feed, index) => {
    const raw = await feed.catch(() => null);
    if (!raw) return;
    const rows = parseDirectory(raw);
    if (!rows.length) return;
    results[index] = rows;
    const byId = new Map<string, Directory[number]>();
    for (const server of results.flat()) {
      if (!byId.has(server.id)) byId.set(server.id, server);
    }
    publish([...byId.values()].sort((a, b) => b.score - a.score));
  }));
}

export async function restoreIndependently(tasks: Record<string, () => Promise<void>>) {
  const keys = Object.keys(tasks);
  const results = await Promise.allSettled(keys.map(async key => tasks[key]()));
  return keys.filter((_, i) => results[i].status === "rejected");
}

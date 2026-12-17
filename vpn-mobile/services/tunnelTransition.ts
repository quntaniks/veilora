export function refreshSelection<T extends { id: string; custom?: boolean; countryShort: string }>(
  previous: T | null, available: T[],
): T | null {
  if (previous?.custom) return previous;
  return available.find(s => s.id === previous?.id && s.countryShort === previous.countryShort)
    ?? available.find(s => s.countryShort === previous?.countryShort)
    ?? (previous ? null : available[0] ?? null);
}

export async function waitForState<T>(
  read: () => Promise<T | null>, matches: (state: T) => boolean, timeout = 10000,
): Promise<T> {
  const deadline = Date.now() + timeout;
  const expired = () => new Error("Android did not confirm the VPN change. Check VPN settings and retry.");
  while (Date.now() < deadline) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const state = await Promise.race([
        read(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(expired()), Math.max(0, deadline - Date.now()));
        }),
      ]);
      if (state && matches(state)) return state;
    } finally {
      clearTimeout(timer);
    }
    await new Promise(resolve => setTimeout(resolve, Math.min(150, Math.max(0, deadline - Date.now()))));
  }
  throw expired();
}

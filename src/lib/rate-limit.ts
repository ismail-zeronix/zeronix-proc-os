import "server-only";

const g = globalThis as unknown as { rateHits?: Map<string, number[]> };
const hits: Map<string, number[]> = (g.rateHits ??= new Map());

/**
 * True when `key` has been used fewer than `max` times in the last `windowMs`; counts this use. Kept per process, which
 * is enough for one web server.
 */
export function allow(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= max) {
    hits.set(key, list);
    return false;
  }
  list.push(now);
  hits.set(key, list);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < 3600_000)) hits.delete(k);
  return true;
}

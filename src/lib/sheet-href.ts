/** The list's own address with `key` set (or taken out): opens a sheet beside the list and keeps its search, sort and page. */
export function sheetHref(path: string, sp: Record<string, string | string[] | undefined>, key: string, value?: string | number | null): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) if (k !== key && typeof v === "string") q.set(k, v);
  if (value != null) q.set(key, String(value));
  const s = q.toString();
  return s ? `${path}?${s}` : path;
}

import { zeronixFeatures } from "@/lib/edition";
import { currentOrgId } from "@/lib/org";
import { saveSnapshots } from "@/lib/strategy/snapshots";

const TICK_MS = 3 * 3600_000;
const g = globalThis as unknown as { __strategyTimer?: NodeJS.Timeout; __strategyDown?: boolean };

/**
 * Strategy › Business pulse snapshots (lib/strategy/snapshots.ts): every 3 hours the running month is saved, and when a
 * month has ended it is closed with its final figures. Zeronix's own install only. An outage is logged once.
 */
async function tick() {
  if (!zeronixFeatures()) return;
  try {
    const r = await saveSnapshots(await currentOrgId());
    if (r.closed) console.log(`[strategy] month ${r.closed} closed and saved`);
    if (g.__strategyDown) console.log("[strategy] snapshots are back");
    g.__strategyDown = false;
  } catch (e) {
    if (!g.__strategyDown) console.error("[strategy] snapshot failed", e);
    g.__strategyDown = true;
  }
}

export function startStrategyScheduler() {
  if (g.__strategyTimer) return;
  g.__strategyTimer = setInterval(() => void tick(), TICK_MS);
  g.__strategyTimer.unref?.();
  setTimeout(() => void tick(), 60_000).unref?.();
}

import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { schema } from "@/db";
import { dubaiToday } from "@/lib/dates";
import { withOrg } from "@/lib/org";
import { dashboard } from "./dashboard";
import type { Forecast } from "./forecast";
import { businessPulse, liveKpis, planKpiInputs } from "./pulse";

/**
 * Monthly snapshots of the Business pulse (strategy_snapshots). The worker saves the running month a few times a day;
 * when a new month starts, the last one gets its final figures and is closed for good. The forecast kept on a month is
 * the one for the month after, as it stood when the month ended, so it can be checked against what really came in.
 */

const S = schema.strategySnapshots;

export async function saveSnapshots(orgId: number): Promise<{ month: string; closed: string | null }> {
  const p = await businessPulse(orgId);
  const d = await dashboard(orgId, dubaiToday());
  const kpis = liveKpis(p, planKpiInputs({ exec: d.exec, owners: d.founders }));
  const now = p.months.at(-1)!;
  const last = p.months.at(-2)!;
  const engine = { leads: p.sales.leadsNow, quotesSent: p.sales.quotesSentNow, won: p.sales.wonNow, calls: p.activity.callsNow, pipeline: p.sales.open, owedToUs: p.owedToUs.owed, weOwe: p.weOwe.owed, cash: p.cash };
  return withOrg(orgId, async (tx) => {
    let closed: string | null = null;
    const [prev] = await tx.select({ id: S.id, closed: S.closed, figures: S.figures }).from(S).where(and(eq(S.organizationId, orgId), eq(S.month, last.month)));
    if (!prev) {
      // the portal was not saving yet: keep the month's final figures, without a forecast (none was made)
      await tx.insert(S).values({ organizationId: orgId, month: last.month, figures: { ...last }, closed: true });
      closed = last.month;
    } else if (!prev.closed) {
      // its own figures, final now; the forecast and KPIs stay as they were at the end of that month
      await tx.update(S).set({ figures: { ...prev.figures, ...last }, closed: true, savedAt: new Date() }).where(eq(S.id, prev.id));
      closed = last.month;
    }
    await tx
      .insert(S)
      .values({ organizationId: orgId, month: now.month, figures: { ...now, ...engine }, forecast: { ...p.forecast }, kpis })
      .onConflictDoUpdate({ target: [S.organizationId, S.month], set: { figures: { ...now, ...engine }, forecast: { ...p.forecast }, kpis, savedAt: new Date() }, setWhere: eq(S.closed, false) });
    return { month: now.month, closed };
  });
}

export interface ForecastCheck {
  /** The month the forecast was for. */
  month: string;
  low: number;
  likely: number;
  high: number;
  actual: number;
}

/** Forecasts saved at the end of past months against the sales that month really brought (newest first). */
export async function forecastChecks(orgId: number, actualByMonth: Map<string, number>, limit = 6): Promise<ForecastCheck[]> {
  const rows = await withOrg(orgId, (tx) =>
    tx
      .select({ forecast: S.forecast })
      .from(S)
      .where(and(eq(S.organizationId, orgId), eq(S.closed, true)))
      .orderBy(desc(S.month))
      .limit(limit),
  );
  const out: ForecastCheck[] = [];
  for (const r of rows) {
    const f = r.forecast as Partial<Forecast>;
    if (!f.month || f.likely == null || !actualByMonth.has(f.month)) continue;
    out.push({ month: f.month, low: f.low ?? 0, likely: f.likely, high: f.high ?? 0, actual: actualByMonth.get(f.month)! });
  }
  return out;
}

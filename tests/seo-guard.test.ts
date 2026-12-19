import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { type DfsResponse, monthOf } from "@/lib/website/dataforseo-core";
import { agoLabel, estimateOf, MAX_CALLS_PER_HOUR, refusal, type SpendNow } from "@/lib/website/dfs-guard-core";

vi.mock("server-only", () => ({}));

/** The DataForSEO spending guard: what a request may cost, when it is refused, and that the same question is paid once. */

const now = (more: Partial<SpendNow> = {}): SpendNow => ({ budgetUsd: 10, dailyUsd: 2, monthUsd: 0, todayUsd: 0, hourCalls: 0, ...more });

describe("the limits", () => {
  it("prices links and lookups by the rows they may return", () => {
    expect(estimateOf("free")).toBe(0);
    expect(estimateOf("backlinks", [{ target: "x.com", limit: 1000 }])).toBeCloseTo(0.051);
    expect(estimateOf("labs", [{ keyword: "x", limit: 500 }])).toBeCloseTo(0.06);
    expect(estimateOf("difficulty", [{ keywords: ["a", "b"] }])).toBeCloseTo(0.0102);
    expect(estimateOf("serp", [{ keyword: "a" }, { keyword: "b" }])).toBeCloseTo(estimateOf("serp") * 2);
  });

  it("says why a request may not go", () => {
    expect(refusal(now(), 0.1)).toBeNull();
    expect(refusal(now({ budgetUsd: 0 }), 0.1)).toMatch(/monthly budget is 0/);
    expect(refusal(now({ budgetUsd: 0 }), 0)).toBeNull(); // free requests are never stopped
    expect(refusal(now({ monthUsd: 9.95 }), 0.1)).toMatch(/budget is used up \(USD 9\.95 of 10\.00; this needs up to 0\.10\)/);
    expect(refusal(now({ todayUsd: 1.95 }), 0.1)).toMatch(/Today's DataForSEO limit/);
    expect(refusal(now({ todayUsd: 1.9 }), 0.1)).toBeNull(); // exactly up to the limit
    expect(refusal(now({ hourCalls: MAX_CALLS_PER_HOUR }), 0.001)).toMatch(/last hour/);
  });

  it("names the day", () => {
    expect([0, 1, 4].map(agoLabel)).toEqual(["today", "yesterday", "4 days ago"]);
  });
});

describe.skipIf(!process.env.SITE_DATABASE_URL)("with the website database", () => {
  const tag = `guard-${Date.now()}`;
  let id = 0;
  let was: { value: Record<string, unknown>; updatedBy: number | null } | undefined;
  const ok = (cost: number, result: unknown = [{ n: 1 }]): DfsResponse => ({ status_code: 20000, cost, tasks: [{ status_code: 20000, result: result as never, cost }] });
  const answers = (cost: number) => vi.fn(async () => new Response(JSON.stringify(ok(cost)))) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
  const limits = async (budgetUsd: number, dailyUsd: number) => {
    const { patchDfs } = await import("@/lib/website/dataforseo");
    const { encryptSecret } = await import("@/lib/crypto");
    const { dubaiDay } = await import("@/lib/website/traffic");
    const { spendNow } = await import("@/lib/website/dfs-guard");
    await patchDfs({ login: "test", password: encryptSecret("test"), budgetUsd: 1000, dailyUsd: 1000, lastError: "", spend: { month: monthOf(dubaiDay()), usd: 0 } });
    // above what other requests of this database already spent today
    const s = await spendNow();
    await patchDfs({ budgetUsd: s.monthUsd + budgetUsd, dailyUsd: s.todayUsd + dailyUsd });
    return s;
  };

  beforeAll(async () => {
    const { siteDb, siteSchema } = await import("@/db/site");
    const { eq } = await import("drizzle-orm");
    const S = siteSchema.siteSettings;
    [was] = await siteDb.select({ value: S.value, updatedBy: S.updatedBy }).from(S).where(eq(S.key, "dataforseo"));
    [{ id }] = await siteDb.insert(siteSchema.siteSeoProjects).values({ domain: `${tag}.example`, name: tag }).returning({ id: siteSchema.siteSeoProjects.id });
  });
  afterAll(async () => {
    const { siteDb, siteSchema } = await import("@/db/site");
    const { eq } = await import("drizzle-orm");
    const S = siteSchema.siteSettings;
    if (was) await siteDb.update(S).set(was).where(eq(S.key, "dataforseo"));
    else await siteDb.delete(S).where(eq(S.key, "dataforseo"));
    await siteDb.delete(siteSchema.siteSeoCalls).where(eq(siteSchema.siteSeoCalls.projectId, id));
    await siteDb.delete(siteSchema.siteSeoProjects).where(eq(siteSchema.siteSeoProjects.id, id));
  });

  it("pays once for the same question, and counts the real cost", async () => {
    const { call } = await import("@/lib/website/dataforseo");
    const { spendNow } = await import("@/lib/website/dfs-guard");
    const before = await limits(5, 5);
    const f = answers(0.0123);
    const body = [{ keywords: [tag], location_code: 2784 }];
    expect((await call(id, "volume", "/x", body, f)).cost).toBe(0.0123);
    const again = await call(id, "volume", "/x", body, f);
    expect(again.cost).toBe(0);
    expect(again.tasks?.[0].result).toEqual([{ n: 1 }]);
    expect(f).toHaveBeenCalledTimes(1);
    await call(id, "volume", "/x", [{ keywords: [tag], location_code: 2682 }], f); // another country is another question
    await call(id, "serp", "/x", body, f); // rankings are measured each time
    await call(id, "serp", "/x", body, f);
    expect(f).toHaveBeenCalledTimes(4);
    const s = await spendNow();
    expect(s.todayUsd - before.todayUsd).toBeCloseTo(0.0492, 4);
    expect(s.hourCalls - before.hourCalls).toBe(4); // the reused answer is no request
  });

  it("stops at the daily limit before anything is sent, also for requests at the same moment", async () => {
    const { call } = await import("@/lib/website/dataforseo");
    const { LimitReached } = await import("@/lib/website/dfs-guard");
    const one = estimateOf("backlinks", [{ target: "a", limit: 1000 }]);
    await limits(5, one * 2.5);
    const f = answers(one);
    const done = await Promise.allSettled([1, 2, 3, 4, 5].map((i) => call(id, "backlinks", "/y", [{ target: `${tag}-${i}`, limit: 1000 }], f)));
    expect(done.filter((d) => d.status === "fulfilled")).toHaveLength(2);
    expect(f).toHaveBeenCalledTimes(2);
    const no = done.find((d) => d.status === "rejected") as PromiseRejectedResult;
    expect(no.reason).toBeInstanceOf(LimitReached);
    expect(no.reason.message).toMatch(/Today's DataForSEO limit/);
  });

  it("counts a request without an answer as paid, and one that never left as free", async () => {
    const { call } = await import("@/lib/website/dataforseo");
    const { spendNow } = await import("@/lib/website/dfs-guard");
    const before = await limits(5, 5);
    const fail = (name: string) => vi.fn(async () => Promise.reject(Object.assign(new Error("no answer"), { name }))) as unknown as typeof fetch;
    await expect(call(id, "speed", "/z", [{ url: 1 }], fail("TypeError"))).rejects.toThrow("no answer");
    expect((await spendNow()).todayUsd).toBeCloseTo(before.todayUsd, 5);
    await expect(call(id, "speed", "/z", [{ url: 2 }], fail("TimeoutError"))).rejects.toThrow("no answer");
    expect((await spendNow()).todayUsd - before.todayUsd).toBeCloseTo(estimateOf("speed"), 5);
  });

  it("asks before a job that costs much or was just done", async () => {
    const { priceOf } = await import("@/lib/website/dfs-price");
    const { getProject } = await import("@/lib/website/seo-projects");
    await limits(5, 5);
    const p = (await getProject(id))!;
    expect(await priceOf(p, "speed")).toMatchObject({ ask: false, again: null });
    const gap = { ...p, linksAt: new Date(Date.now() - 3 * 86400_000), competitors: ["a.com", "b.com"] };
    expect(await priceOf(gap, "linkgap")).toMatchObject({ ask: true, again: "3 days ago" });
    await limits(0.0001, 5);
    await expect(priceOf(p, "speed")).rejects.toThrow(/budget is used up/);
  });

  it("shows where the money went", async () => {
    const { spendByKind } = await import("@/lib/website/dfs-guard");
    const volume = (await spendByKind()).find((k) => k.kind === "volume")!;
    expect(volume.calls).toBeGreaterThanOrEqual(2);
    expect(volume.reused).toBeGreaterThanOrEqual(1);
    expect(volume.saved).toBeGreaterThan(0.012);
  });
});

import "dotenv/config";
import { afterAll, describe, expect, it, vi } from "vitest";
import { touchOf } from "../website/src/lib/track";
import { checkoutSchema } from "@/lib/website/store-core";
import { eventSchema } from "@/lib/website/traffic";

vi.mock("server-only", () => ({}));

const { promoResults, resultsPeriod } = await import("@/lib/website/promo-results");
const { siteDb, siteSchema } = await import("@/db/site");
const { eq, inArray } = await import("drizzle-orm");

describe("offer and collection touches (the data-promo marks)", () => {
  it("reads an offer section, a banner inside it, the home strip and a collection", () => {
    expect(touchOf("cp:white-friday:ab12cd")).toEqual({ campaign: "white-friday", section: "ab12cd" });
    expect(touchOf("cp:white-friday:ab12cd:2")).toEqual({ campaign: "white-friday", section: "ab12cd" });
    expect(touchOf("cp:white-friday:home-strip")).toEqual({ campaign: "white-friday", section: "home-strip" });
    expect(touchOf("cp:white-friday")).toEqual({ campaign: "white-friday" });
    expect(touchOf("col:ai-laptops")).toEqual({ collection: "ai-laptops" });
  });

  it("ignores anything else", () => {
    expect(touchOf("quote-header")).toBeNull();
    expect(touchOf("cp:Bad Slug:x")).toBeNull();
    expect(touchOf("col:")).toBeNull();
  });
});

describe("checkout attribution", () => {
  const order = {
    items: [{ slug: "hp-840", qty: 1 }],
    name: "Test Buyer",
    email: "buyer@example.com",
    phone: "+971 50 482 7316",
    company: "",
    trn: "",
    delivery: "pickup" as const,
    address: { emirate: "", area: "", street: "" },
    payment: "cod" as const,
    notes: "",
  };

  it("keeps a valid touch and works without one", () => {
    expect(checkoutSchema.parse({ ...order, attribution: { campaign: "white-friday", section: "ab12cd" } }).attribution).toEqual({ campaign: "white-friday", section: "ab12cd" });
    expect(checkoutSchema.parse(order).attribution).toBeUndefined();
  });

  it("refuses a touch that is not a slug", () => {
    expect(checkoutSchema.safeParse({ ...order, attribution: { campaign: "<script>" } }).success).toBe(false);
  });
});

describe("tracker events", () => {
  it("accepts the promotion and cart events", () => {
    for (const type of ["promo_view", "promo_click", "add_to_cart"]) expect(eventSchema.safeParse({ type, path: "/offers/x", sid: "abcdef123456", target: "cp:x:ab12" }).success).toBe(true);
  });
});

describe("results period", () => {
  const now = Date.parse("2026-12-20T10:00:00Z");
  it("uses the offer's dates up to now while it runs", () => {
    const p = resultsPeriod("", { startsAt: new Date("2026-12-15T00:00:00Z"), endsAt: new Date("2027-01-02T20:00:00Z") }, now);
    expect(p).toEqual({ from: new Date("2026-12-15T00:00:00Z"), to: new Date(now), key: "offer" });
  });
  it("stops at the end of an ended offer", () => {
    expect(resultsPeriod("", { startsAt: new Date("2026-11-01T00:00:00Z"), endsAt: new Date("2026-11-30T20:00:00Z") }, now).to).toEqual(new Date("2026-11-30T20:00:00Z"));
  });
  it("falls back to the last 30 or 90 days", () => {
    expect(resultsPeriod("", null, now)).toMatchObject({ key: "30", from: new Date(now - 30 * 86_400_000) });
    expect(resultsPeriod("90", { startsAt: new Date("2026-12-15T00:00:00Z"), endsAt: null }, now)).toMatchObject({ key: "90" });
  });
});

describe("promoResults (needs the dev site database)", () => {
  const slug = `t-results-${Date.now()}`;
  const E = siteSchema.siteEvents;
  const O = siteSchema.siteOrders;
  const eventIds: number[] = [];
  const orderIds: number[] = [];

  afterAll(async () => {
    if (eventIds.length) await siteDb.delete(E).where(inArray(E.id, eventIds));
    if (orderIds.length) await siteDb.delete(O).where(inArray(O.id, orderIds));
  });

  it("counts page views, section views and clicks, add-to-carts and attributed orders", async () => {
    const at = new Date();
    const ev = (type: string, sessionKey: string, extra: Partial<typeof E.$inferInsert> = {}) => ({ type, sessionKey, visitorKey: `v-${sessionKey}`, at, path: `/offers/${slug}`, ...extra });
    const rows = await siteDb
      .insert(E)
      .values([
        ev("pageview", "s1"),
        ev("pageview", "s2"),
        ev("promo_view", "s1", { target: `cp:${slug}:hero1` }),
        ev("promo_view", "s2", { target: `cp:${slug}:hero1` }),
        ev("promo_click", "s1", { target: `cp:${slug}:hero1:2` }),
        ev("add_to_cart", "s1", { path: "/products/x/y", target: "y" }),
        // a visit that never came near the offer
        ev("add_to_cart", "s3", { path: "/products/x/y", target: "y" }),
      ])
      .returning({ id: E.id });
    eventIds.push(...rows.map((r) => r.id));
    const base = { name: "Test", email: "t@example.com", payment: "cod" as const, subtotal: "100.00", vat: "5.00", total: "105.00" };
    const orders = await siteDb
      .insert(O)
      .values([
        { ...base, number: `T-${slug}-1`, attribution: { campaign: slug, section: "hero1" } },
        { ...base, number: `T-${slug}-2`, status: "cancelled" as const, attribution: { campaign: slug } },
      ])
      .returning({ id: O.id });
    orderIds.push(...orders.map((o) => o.id));

    const r = await promoResults("campaign", slug, new Date(at.getTime() - 60_000), new Date(at.getTime() + 60_000));
    expect(r.pageViews).toBe(2);
    expect(r.visitors).toBe(2);
    expect(r.sections).toEqual([{ section: "hero1", views: 2, clicks: 1 }]);
    expect(r.clicks).toBe(1);
    expect(r.addToCarts).toBe(1);
    expect(r.orders).toBe(1);
    expect(r.revenue).toBe(105);
    expect(r.recentOrders.map((o) => o.status).sort()).toEqual(["cancelled", "new"]);
    const [kept] = await siteDb.select({ a: O.attribution }).from(O).where(eq(O.id, orderIds[0]));
    expect(kept.a).toEqual({ campaign: slug, section: "hero1" });
  });
});

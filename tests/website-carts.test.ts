import { describe, expect, it } from "vitest";
import { alertWorthy, itemsLine, applyCartOffer, cartSyncSchema, cartValue, idleFor, reminderDraft } from "@/lib/website/carts-core";
import { readRecoveryToken, recoveryToken } from "@/lib/website/carts-token";

const SECRET = "test-secret-long-enough";

describe("abandoned carts: offers", () => {
  const lines = [
    { unitPrice: "4489.00", qty: 1 },
    { unitPrice: "99.99", qty: 3 },
  ];
  it("takes a percentage off each unit price, rounded to the fil", () => {
    const { lines: out, fee } = applyCartOffer(lines, "35.00", "5");
    expect(out.map((l) => l.unitPrice)).toEqual(["4264.55", "94.99"]);
    expect(fee).toBe("35.00");
  });
  it("free delivery zeroes the charge and leaves prices alone", () => {
    const { lines: out, fee } = applyCartOffer(lines, "35.00", "free-delivery");
    expect(out).toBe(lines);
    expect(fee).toBe("0.00");
  });
  it("no offer changes nothing", () => {
    expect(applyCartOffer(lines, "35.00", "")).toEqual({ lines, fee: "35.00" });
  });
  it("adds up the cart as the browser showed it", () => {
    expect(cartValue([{ price: "99.99", qty: 3 }, { price: "0.01", qty: 1 }])).toBe("299.98");
  });
});

describe("abandoned carts: the reminder link", () => {
  it("reads back a link it made", () => {
    const t = recoveryToken(42, Date.now() + 60_000, SECRET);
    expect(readRecoveryToken(t, SECRET)?.cartId).toBe(42);
  });
  it("refuses another cart id, another secret, or an ended link", () => {
    const t = recoveryToken(42, Date.now() + 60_000, SECRET);
    expect(readRecoveryToken(t.replace(/^42/, "43"), SECRET)).toBeNull();
    expect(readRecoveryToken(t, "another-secret-entirely")).toBeNull();
    expect(readRecoveryToken(recoveryToken(42, Date.now() - 1, SECRET), SECRET)).toBeNull();
    expect(readRecoveryToken("garbage", SECRET)).toBeNull();
  });
});

describe("checkout alert", () => {
  const c = { stage: "checkout", itemCount: 1, email: "a@example.com", phone: "+971 501234567" };
  it("waits for an email and a mobile, or for an email and a code asked for", () => {
    expect(alertWorthy(c, false)).toBe(true);
    expect(alertWorthy({ ...c, phone: "" }, false)).toBe(false);
    expect(alertWorthy({ ...c, phone: "" }, true)).toBe(true);
    expect(alertWorthy({ ...c, email: "" }, true)).toBe(false);
    expect(alertWorthy({ ...c, stage: "cart" }, true)).toBe(false);
    expect(alertWorthy({ ...c, itemCount: 0 }, true)).toBe(false);
  });
  it("names the first three items", () => {
    expect(itemsLine([1, 2, 3, 4, 5].map((n) => ({ name: `P${n}`, qty: n })))).toBe("1 × P1, 2 × P2, 3 × P3, +2 more");
  });
});

describe("abandoned carts: sync and wording", () => {
  it("accepts a browser cart and refuses a bad price", () => {
    const ok = cartSyncSchema.safeParse({ key: "abcdef1234567890", items: [{ slug: "hp-840", name: "HP 840", href: "/products/laptops/hp-840", image: null, price: "4489.00", qty: 1 }] });
    expect(ok.success).toBe(true);
    expect(ok.success && ok.data.stage).toBe("cart");
    const bad = cartSyncSchema.safeParse({ key: "abcdef1234567890", items: [{ slug: "x", name: "x", href: "/", image: null, price: "-1", qty: 1 }] });
    expect(bad.success).toBe(false);
  });
  it("drafts by first name and offer", () => {
    const d = reminderDraft({ name: "Sara Khan", items: [{ name: "HP EliteBook 840" }] }, "10");
    expect(d.subject).toContain("10% off");
    expect(d.message).toMatch(/^Hi Sara,/);
    expect(d.message).toContain("HP EliteBook 840");
    expect(reminderDraft({ name: "", items: [{ name: "a" }, { name: "b" }] }, "free-delivery").message).toContain("the 2 items");
  });
  it("says how long a cart has been idle", () => {
    const now = Date.parse("2026-12-03T12:00:00Z");
    expect(idleFor(new Date(now - 20 * 60_000), now)).toBe("20 min");
    expect(idleFor(new Date(now - 5 * 3600_000), now)).toBe("5 hours");
    expect(idleFor(new Date(now - 3 * 86400_000), now)).toBe("3 days");
  });
});

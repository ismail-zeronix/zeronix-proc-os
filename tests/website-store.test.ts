import { describe, expect, it } from "vitest";
import { totals } from "@/lib/quotation";
import { applyCartOffer } from "@/lib/website/carts-core";
import { exportUnit } from "../website/src/lib/price";
import { checkoutSchema, deliveryFee, paymentsFrom, uaeMobileOk, unpaidCard, UNPAID_AFTER, deliveryZones, exportLines, highestDeliveryFee, sessionOpen, markedUp, orderNumber, orderTotals, profileSchema, salesLinesForWebOrder } from "@/lib/website/store-core";

const checkout = {
  items: [{ slug: "lenovo-thinkpad-e14", qty: 2 }],
  name: "Aisha Khan",
  email: "aisha@example.com",
  phone: "+971 50 482 7316",
  company: "",
  trn: "",
  delivery: "delivery" as const,
  address: { emirate: "Dubai" as const, area: "Business Bay", street: "Bay Square 3, office 401" },
  payment: "bank" as const,
  notes: "",
};

describe("store", () => {
  it("adds the markup and rounds up to a price ending in 9", () => {
    expect(markedUp("4149.00", 8)).toBe("4489.00");
    expect(markedUp(655, 8)).toBe("709.00");
    expect(markedUp(4149, 0)).toBe("4149.00");
    expect(markedUp(3332.99, 0)).toBe("3339.00");
    expect(markedUp(1000, 10)).toBe("1109.00");
  });

  it("splits the VAT out of VAT-inclusive totals, in whole fils", () => {
    expect(orderTotals([{ qty: 2, unitPrice: "4489.00" }, { qty: 1, unitPrice: "709.00" }])).toEqual({ subtotal: "9225.71", vat: "461.29", total: "9687.00" });
    expect(orderTotals([{ qty: 1, unitPrice: "105.00" }])).toEqual({ subtotal: "100.00", vat: "5.00", total: "105.00" });
  });

  it("numbers web orders", () => {
    expect(orderNumber(12)).toBe("WEB-00012");
  });

  it("checks the checkout form", () => {
    expect(checkoutSchema.safeParse(checkout).success).toBe(true);
    expect(checkoutSchema.safeParse({ ...checkout, items: [] }).error?.issues[0].message).toBe("Your cart is empty");
    expect(checkoutSchema.safeParse({ ...checkout, address: { emirate: "", area: "", street: "" } }).error?.issues[0].message).toBe("Please fill in the delivery address");
    expect(checkoutSchema.safeParse({ ...checkout, delivery: "pickup", address: { emirate: "", area: "", street: "" } }).success).toBe(true);
    // one address line (2026-12-10): area may be empty
    expect(checkoutSchema.safeParse({ ...checkout, address: { emirate: "Dubai", area: "", street: "Bay Square 3, Business Bay" } }).success).toBe(true);
    expect(checkoutSchema.safeParse({ ...checkout, address: { emirate: "Dubai", area: "", street: "B" } }).success).toBe(false);
    expect(checkoutSchema.safeParse({ ...checkout, trn: "12345" }).error?.issues[0].message).toBe("A UAE TRN has 15 digits and starts with 100");
    expect(checkoutSchema.safeParse({ ...checkout, trn: "100 2345 6789 0003" }).success).toBe(true);
    expect(checkoutSchema.safeParse({ ...checkout, payment: "crypto" }).success).toBe(false);
    expect(checkoutSchema.safeParse({ ...checkout, items: [{ slug: "x", qty: 101 }] }).success).toBe(false);
  });

  it("checks the profile", () => {
    expect(profileSchema.safeParse({ name: "", phone: "", company: "", trn: "", address: { emirate: "", area: "", street: "" } }).success).toBe(true);
    expect(profileSchema.safeParse({ name: "A", phone: "abc", company: "", trn: "", address: { emirate: "", area: "", street: "" } }).success).toBe(false);
  });
});

describe("outside the UAE", () => {
  const abroad = { ...checkout, phone: "+254 712345678", delivery: "export" as const, payment: "cod" as const, address: { emirate: "" as const, area: "Nairobi", street: "", country: "KE", agent: { name: "", phone: "", address: "" } } };
  const lines = [{ qty: 2, unitPrice: "4489.00" }, { qty: 3, unitPrice: "99.99" }];

  it("takes the 5% VAT out of each price, and adds none", () => {
    expect(exportLines(lines).map((l) => l.unitPrice)).toEqual(["4275.24", "95.23"]);
    expect(orderTotals(exportLines(lines), 0)).toEqual({ subtotal: "8836.17", vat: "0.00", total: "8836.17" });
  });
  it("shows the shopper the price the portal charges, with and without an offer", () => {
    for (let fils = 101; fils < 900_000; fils += 997) {
      const price = (fils / 100).toFixed(2);
      for (const pct of ["", "5", "10"] as const) expect(exportUnit(price, Number(pct)).toFixed(2)).toBe(exportLines(applyCartOffer([{ unitPrice: price, qty: 1 }], "0", pct).lines)[0].unitPrice);
    }
  });
  // online orders are UAE only (owner 2026-12-13): buyers abroad order on WhatsApp
  it("takes no export order and no foreign mobile at the checkout", () => {
    expect(checkoutSchema.safeParse(abroad).success).toBe(false);
    expect(checkoutSchema.safeParse({ ...checkout, phone: "+254 712345678" }).error?.issues[0].message).toMatch(/UAE mobile/);
  });
  it("takes a real UAE mobile only", () => {
    for (const ok of ["+971 50 482 7316", "0554827316", "971564827316", "00971 58 482 7316"]) expect(uaeMobileOk(ok)).toBe(true);
    for (const bad of ["0501234567", "+971 50 000 0000", "+971 51 482 7316", "+971 4 123 4567", "+254 712345678", "05048273", "abc"]) expect(uaeMobileOk(bad)).toBe(false);
  });
  it("offers card and bank transfer only to shoppers in the UAE", () => {
    const all = ["card", "request", "cod", "bank"] as const;
    expect(paymentsFrom([...all], "AE", true)).toEqual([...all]);
    expect(paymentsFrom([...all], "", true)).toEqual([...all]);
    expect(paymentsFrom([...all], "KE", true)).toEqual(["request", "cod"]);
    expect(paymentsFrom([...all], "KE", false)).toEqual([...all]);
    expect(paymentsFrom(["card", "bank"], "KE", true)).toEqual(["request"]);
  });
});

describe("customer sessions", () => {
  const day = 86400_000;
  const s = (created: number, seen: number, ended = false) => ({ createdAt: new Date(Date.now() - created * day), lastSeenAt: new Date(Date.now() - seen * day), endedAt: ended ? new Date() : null });
  it("lasts 90 days after the last visit, a year at most, and stops when ended", () => {
    expect(sessionOpen(s(300, 89))).toBe(true);
    expect(sessionOpen(s(300, 91))).toBe(false);
    expect(sessionOpen(s(366, 0))).toBe(false);
    expect(sessionOpen(s(1, 0, true))).toBe(false);
  });
});

describe("delivery charge", () => {
  const rules = { fee: 35, freeAbove: 5000, emirateFees: { Fujairah: 50 } };

  it("charges the flat fee below the free-delivery amount", () => {
    expect(deliveryFee(rules, "1418.00", "delivery", "Dubai")).toBe("35.00");
  });
  it("uses the emirate's own fee when there is one", () => {
    expect(deliveryFee(rules, 1418, "delivery", "Fujairah")).toBe("50.00");
  });
  it("is free at or above the free-delivery amount, emirate fee or not", () => {
    expect(deliveryFee(rules, 5000, "delivery", "Dubai")).toBe("0.00");
    expect(deliveryFee(rules, 6589, "delivery", "Fujairah")).toBe("0.00");
  });
  it("is always free when collecting from the office", () => {
    expect(deliveryFee(rules, 10, "pickup", "Dubai")).toBe("0.00");
  });
  it("is free with no rules saved yet (old settings rows), and a flat fee needs no free amount", () => {
    expect(deliveryFee(undefined, 10, "delivery", "Dubai")).toBe("0.00");
    expect(deliveryFee({ fee: 25, freeAbove: 0, emirateFees: {} }, 99999, "delivery")).toBe("25.00");
  });
  // owner 2026-12-02: further emirates pay more and need a bigger order to deliver free
  const byEmirate = {
    fee: 20,
    freeAbove: 500,
    emirateFees: { "Abu Dhabi": 30, "Umm Al Quwain": 35, "Ras Al Khaimah": 35, Fujairah: 35 },
    emirateFreeAbove: { "Abu Dhabi": 1000, "Umm Al Quwain": 1000, "Ras Al Khaimah": 1000, Fujairah: 1000 },
  };
  it("uses each emirate's own free-delivery amount", () => {
    expect(deliveryFee(byEmirate, 499, "delivery", "Dubai")).toBe("20.00");
    expect(deliveryFee(byEmirate, 500, "delivery", "Sharjah")).toBe("0.00");
    expect(deliveryFee(byEmirate, 600, "delivery", "Abu Dhabi")).toBe("30.00");
    expect(deliveryFee(byEmirate, 600, "delivery", "Fujairah")).toBe("35.00");
    expect(deliveryFee(byEmirate, 1000, "delivery", "Ras Al Khaimah")).toBe("0.00");
    // an emirate with 0 as its own amount never delivers free
    expect(deliveryFee({ ...byEmirate, emirateFreeAbove: { Fujairah: 0 } }, 99999, "delivery", "Fujairah")).toBe("35.00");
  });
  it("groups emirates that pay the same into zones, and finds the most an order pays anywhere", () => {
    expect(deliveryZones(byEmirate)).toEqual([
      { emirates: ["Dubai", "Sharjah", "Ajman"], fee: 20, freeAbove: 500 },
      { emirates: ["Abu Dhabi"], fee: 30, freeAbove: 1000 },
      { emirates: ["Umm Al Quwain", "Ras Al Khaimah", "Fujairah"], fee: 35, freeAbove: 1000 },
    ]);
    expect(deliveryZones(undefined)).toEqual([{ emirates: ["Dubai", "Abu Dhabi", "Sharjah", "Ajman", "Umm Al Quwain", "Ras Al Khaimah", "Fujairah"], fee: 0, freeAbove: 0 }]);
    expect(highestDeliveryFee(byEmirate, 300)).toBe(35);
    expect(highestDeliveryFee(byEmirate, 700)).toBe(35);
    expect(highestDeliveryFee(byEmirate, 1000)).toBe(0);
  });
  it("adds the charge into the order total, VAT included", () => {
    const t = orderTotals([
      { qty: 2, unitPrice: "709.00" },
      { qty: 1, unitPrice: "35.00" },
    ]);
    expect(t.total).toBe("1453.00");
    expect((Number(t.subtotal) + Number(t.vat)).toFixed(2)).toBe("1453.00");
    expect(t.vat).toBe("69.19");
  });
});

describe("web order into Sales lines", () => {
  const totalOf = (lines: { qty: number; unitPrice: number }[]) => totals(lines, 5).total;
  const line = (name: string, qty: number, unitPrice: string, mpn = "") => ({ name, mpn, qty, unitPrice });

  it("takes the VAT out of each price and adds delivery as its own line", () => {
    const r = salesLinesForWebOrder([line("ThinkPad", 1, "4489.00", "21U2009MIG")], "35.00", "4524.00", totalOf);
    expect(r.lines.map((l) => l.description)).toEqual(["ThinkPad (part no. 21U2009MIG)", "Delivery"]);
    expect(r.lines[0].unitPriceAed).toBeCloseTo(4275.24, 2);
    expect(r.total).toBe(4524);
    expect(r.diff).toBe(0);
  });

  it("lands on the web total, or 1 fils from it when VAT on the subtotal cannot hit it", () => {
    const prices = ["709.00", "3799.01", "4240.01", "6589.00", "11989.00", "99.99", "1.05", "2349.00"];
    for (const a of prices)
      for (const b of prices)
        for (const qty of [1, 2, 3, 7]) {
          const items = [line("A", qty, a), line("B", 1, b)];
          const web = orderTotals(items.map((i) => ({ qty: i.qty, unitPrice: i.unitPrice })));
          const r = salesLinesForWebOrder(items, "0", web.total, totalOf);
          expect(Math.abs(r.diff), `${qty} × ${a} + ${b}`).toBeLessThanOrEqual(0.01);
        }
  });

  it("reports what is left over when no line can take the rounding", () => {
    const items = [line("A", 3, "3799.01")];
    const web = orderTotals([{ qty: 3, unitPrice: "3799.01" }]);
    const r = salesLinesForWebOrder(items, "0", web.total, totalOf);
    expect(Math.abs(r.diff)).toBeLessThanOrEqual(0.05);
    expect(r.total + r.diff).toBeCloseTo(Number(web.total), 2);
  });
});

describe("card payment not completed (2026-12-13)", () => {
  const now = Date.now();
  const o = { payment: "card", paidAt: null, status: "new", createdAt: new Date(now - UNPAID_AFTER - 1000) };
  it("flags an unpaid card order after an hour", () => {
    expect(unpaidCard(o, now)).toBe(true);
    expect(unpaidCard({ ...o, createdAt: new Date(now - 10 * 60_000) }, now)).toBe(false);
  });
  it("leaves paid, cancelled and cash orders alone", () => {
    expect(unpaidCard({ ...o, paidAt: new Date() }, now)).toBe(false);
    expect(unpaidCard({ ...o, status: "cancelled" }, now)).toBe(false);
    expect(unpaidCard({ ...o, payment: "cod" }, now)).toBe(false);
  });
});

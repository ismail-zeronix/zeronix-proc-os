import { describe, expect, it } from "vitest";
import { change, eazytime, forecastMonth, nextMonth, prevMonth, pushPlan, rate, timing } from "@/lib/strategy/forecast";

const measured = (v: number) => ({ value: v, measured: true, basis: 20 });

describe("conversion rates", () => {
  it("uses our own figure once there are enough cases, the stated assumption before", () => {
    expect(rate(3, 10, 0.3)).toEqual({ value: 0.3, measured: true, basis: 10 });
    expect(rate(5, 6, 0.3)).toEqual({ value: 0.3, measured: false, basis: 6 });
    expect(rate(4, 8, 0.3).value).toBe(0.5);
  });
});

describe("next month forecast", () => {
  const base = { month: "2027-01", history: [], toInvoice: 0, waitingQuotes: 0, quoteWin: measured(0.25), deals: [] };

  it("counts orders, quotes and deals once each, and explains every part", () => {
    const f = forecastMonth({
      ...base,
      toInvoice: 10_000,
      waitingQuotes: 40_000,
      deals: [
        { stage: "negotiation", value: 20_000, expectedClose: "2027-01-20", quoted: false },
        { stage: "quoted", value: 50_000, expectedClose: "2027-01-10", quoted: true }, // counted through its quote
        { stage: "new", value: 100_000, expectedClose: null, quoted: false },
        { stage: "won", value: 9_999, expectedClose: null, quoted: false },
      ],
    });
    // 9,000 orders + 10,000 quotes + 13,000 negotiation + 1,250 new (0.05 × 0.25)
    expect(f.parts.find((p) => p.key === "orders")!.value).toBe(9_000);
    expect(f.parts.find((p) => p.key === "quotes")!.value).toBe(10_000);
    expect(f.parts.find((p) => p.key === "deals")!.value).toBe(14_250);
    expect(f.pipeline).toBe(33_250);
    expect(f.trend).toBeNull();
    expect(f.likely).toBe(33_250);
    expect(f.method).toMatch(/pipeline only/);
    expect(f.parts.every((p) => p.how.length > 10)).toBe(true);
  });

  it("blends in the last three months once there are three", () => {
    const f = forecastMonth({ ...base, toInvoice: 20_000, history: [{ month: "2026-09", sales: 1 }, { month: "2026-10", sales: 60_000 }, { month: "2026-11", sales: 90_000 }, { month: "2026-12", sales: 120_000 }] });
    expect(f.trend).toBe(90_000);
    expect(f.likely).toBe(Math.round((18_000 + 90_000) / 2));
    expect(f.parts.map((p) => p.key)).toContain("trend");
  });

  it("keeps orders to invoice as the sure part of the low figure", () => {
    const f = forecastMonth({ ...base, toInvoice: 10_000, waitingQuotes: 40_000 });
    expect(f.likely).toBe(19_000);
    expect(f.low).toBe(14_000);
    expect(f.high).toBe(24_000);
  });

  it("says when the quote win rate is assumed and when history is thin", () => {
    const f = forecastMonth({ ...base, quoteWin: { value: 0.3, measured: false, basis: 2 } });
    expect(f.notes.join(" ")).toMatch(/assumption/);
    expect(f.notes.join(" ")).toMatch(/six months/);
  });

  it("weighs a deal's close date against the forecast month", () => {
    expect(timing("2027-01-31", "2027-01")).toBe(1);
    expect(timing("2026-12-15", "2027-01")).toBe(0.5);
    expect(timing("2027-03-01", "2027-01")).toBe(0);
    expect(timing(null, "2027-01")).toBe(0.25);
  });
});

describe("what to push", () => {
  it("turns the gap into quotes and calls at our own rates", () => {
    const p = pushPlan({ target: 250_000, likely: 180_000, avgQuote: 10_000, quoteWin: measured(0.25), quotesPerCall: 0.1 });
    expect(p.gap).toBe(70_000);
    expect(p.quotes).toBe(28);
    expect(p.quotesPerWeek).toBe(7);
    expect(p.calls).toBe(280);
    expect(p.callsPerDay).toBe(14);
    expect(p.text).toMatch(/28 more quotes/);
  });

  it("asks for a target when there is none, and says so when ahead", () => {
    expect(pushPlan({ target: null, likely: 1, avgQuote: 1, quoteWin: measured(0.5), quotesPerCall: null }).text).toMatch(/Set a monthly sales target/);
    const ahead = pushPlan({ target: 100, likely: 150, avgQuote: 10, quoteWin: measured(0.5), quotesPerCall: null });
    expect(ahead.gap).toBe(-50);
    expect(ahead.quotes).toBe(0);
  });

  it("does not invent a quote count with no won quotes", () => {
    const p = pushPlan({ target: 100_000, likely: 0, avgQuote: null, quoteWin: measured(0.3), quotesPerCall: null });
    expect(p.quotes).toBeNull();
    expect(p.text).toMatch(/no won quotes/);
  });
});

describe("Eazytime, billed yearly", () => {
  const today = "2027-03-15";
  it("counts active customers, MRR, churn and next month's renewals", () => {
    const s = eazytime(
      [
        { customerId: 1, day: "2026-04-10", amount: 1200 }, // renews 2027-04
        { customerId: 2, day: "2025-04-01", amount: 900 }, // older bill of customer 2
        { customerId: 2, day: "2026-05-01", amount: 1200 },
        { customerId: 3, day: "2026-01-10", amount: 2400 }, // lapsed 2027-02-09: churned
        { customerId: 4, day: "2024-01-01", amount: 600 }, // gone long ago: not counted as churn this year
        { customerId: 5, day: "2026-02-20", amount: 1200 }, // due 2027-02-20, still inside 30 days' grace
      ],
      today,
      "2027-04",
    );
    expect(s.active).toBe(3);
    expect(s.arr).toBe(3600);
    expect(s.mrr).toBe(300);
    expect(s.churned).toBe(1);
    expect(s.renewals).toEqual({ customers: 1, value: 1200 });
  });
});

describe("calendar helpers", () => {
  it("steps months across the year end and measures change", () => {
    expect(nextMonth("2026-12")).toBe("2027-01");
    expect(prevMonth("2027-01")).toBe("2026-12");
    expect(change(120, 100)).toBeCloseTo(0.2);
    expect(change(5, 0)).toBeNull();
  });
});

describe("trend before the portal was used", () => {
  it("does not count the empty months before the first sale as a trend of zero", () => {
    const f = forecastMonth({ month: "2027-01", history: [{ month: "2026-09", sales: 0 }, { month: "2026-10", sales: 0 }, { month: "2026-11", sales: 100 }, { month: "2026-12", sales: 200 }], toInvoice: 0, waitingQuotes: 0, quoteWin: { value: 0.3, measured: true, basis: 9 }, deals: [] });
    expect(f.trend).toBeNull();
    expect(f.method).toMatch(/pipeline only/);
  });
});

import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { checkoutMode, requestDetailsSchema, requestReference, STORE_DEFAULTS } = await import("@/lib/website/store-core");
const { requestReceivedEmail, staffRequestEmail } = await import("@/lib/website/store-email-core");
const { exportRequirement, quoteSchema } = await import("@/lib/website/quotes");

const SITE = "https://zeronixtech.com";
const details = {
  country: "OM",
  city: "Muscat",
  address: "Al Khuwair, Way 3021",
  postalCode: "133",
  customerType: "business" as const,
  whatsapp: "+968 9123 4567",
  taxNumber: "OM1100223344",
  shipping: "agent" as const,
  agent: { company: "Gulf Cargo LLC", contact: "Ravi", phone: "+971 55 812 3344", address: "Al Qusais, Dubai" },
  subtotal: "9213.00",
};
const request = {
  reference: requestReference(123),
  name: "Salim Al Harthy",
  company: "Harthy Trading",
  email: "salim@harthy.om",
  phone: "+968 9123 4567",
  notes: "Need them before the 20th.",
  items: [
    { name: "Lenovo ThinkPad E14 Gen 7", mpn: "21U2009MIG", qty: 2, unitPrice: "4489.00" },
    { name: "Dell 24 Monitor <P2425>", mpn: "P2425", qty: 1, unitPrice: "235.00" },
    { name: "HPE ProLiant DL380", mpn: "P52534", qty: 1, unitPrice: null },
  ],
  details,
};

describe("checkout mode (delivery country decides, owner 2026-12-13)", () => {
  it("is online for the UAE or an unknown country, a request anywhere else", () => {
    expect(checkoutMode("AE")).toBe("online");
    expect(checkoutMode("ae")).toBe("online");
    expect(checkoutMode("")).toBe("online");
    expect(checkoutMode("OM")).toBe("request");
    expect(checkoutMode("KE")).toBe("request");
  });

  it("no longer requires a UAE IP by default (the stricter tick is off)", () => {
    expect(STORE_DEFAULTS.uaeOnlyPayments).toBe(false);
    expect(STORE_DEFAULTS.exportOwnerId).toBeNull();
  });

  it("numbers requests ZRX-REQ-000123", () => {
    expect(requestReference(123)).toBe("ZRX-REQ-000123");
    expect(requestReference(1234567)).toBe("ZRX-REQ-1234567");
  });
});

describe("the request's delivery side", () => {
  const ok = { country: "om", city: "Muscat", address: "", postalCode: "", customerType: "individual", whatsapp: "", taxNumber: "", shipping: "zeronix" };

  it("takes a country outside the UAE and fills in an empty cargo agent", () => {
    const r = requestDetailsSchema.parse(ok);
    expect(r.country).toBe("OM");
    expect(r.agent).toEqual({ company: "", contact: "", phone: "", address: "" });
  });

  it("refuses the UAE (that is the normal checkout), a missing city and a made-up shipping choice", () => {
    expect(requestDetailsSchema.safeParse({ ...ok, country: "AE" }).success).toBe(false);
    expect(requestDetailsSchema.safeParse({ ...ok, country: "Oman" }).success).toBe(false);
    expect(requestDetailsSchema.safeParse({ ...ok, city: "" }).success).toBe(false);
    expect(requestDetailsSchema.safeParse({ ...ok, shipping: "free" }).success).toBe(false);
    expect(requestDetailsSchema.safeParse({ ...ok, whatsapp: "12" }).success).toBe(false);
  });

  it("rides on the B2B quote schema with a request key", () => {
    const base = { name: "Salim", company: "", email: "salim@harthy.om", phone: "+968 9123 4567", users: null, budget: "", timeline: "", notes: "", industry: "", items: [{ slug: "thinkpad-e14", name: "ThinkPad", qty: 2 }], sourcePage: "/checkout", cta: "", visitorKey: "" };
    const plain = quoteSchema.parse(base);
    expect(plain.export).toBeUndefined();
    const withExport = quoteSchema.parse({ ...base, export: ok, requestKey: "6f1c2a52-6a39-4c43-9e0a-2f7c1c1f0b11" });
    expect(withExport.export?.country).toBe("OM");
    expect(quoteSchema.safeParse({ ...base, export: ok, requestKey: "not-a-uuid" }).success).toBe(false);
  });
});

describe("request emails", () => {
  it("tells the customer nothing was paid, with the reference and an estimate only", () => {
    const m = requestReceivedEmail(request, SITE);
    expect(m.subject).toBe("Your Zeronix International Order Request – ZRX-REQ-000123");
    expect(m.text).toContain("No payment has been collected");
    expect(m.text).toContain("Oman");
    expect(m.text).toContain("Estimated product subtotal");
    expect(m.text).toContain("AED 9,213.00");
    expect(m.text).toContain("To be confirmed");
    expect(m.text).toContain("On request"); // the quote-only server
    expect(m.text).toContain("Gulf Cargo LLC");
    expect(m.html).toContain("Dell 24 Monitor &lt;P2425&gt;"); // escaped
    expect(m.text).not.toMatch(/Free|AED 0\.00|VAT 0%/);
  });

  it("gives the team the country and reference in the subject and a link to Website › Leads", () => {
    const m = staffRequestEmail(request, SITE, "https://zeronixos.online/");
    expect(m.subject).toBe("New International Order Request – Oman – ZRX-REQ-000123");
    expect(m.html).toContain('href="https://zeronixos.online/website/leads?kind=export"');
    expect(m.text).toContain("Tax number: OM1100223344");
    expect(m.text).toContain("WhatsApp: +968 9123 4567");
    expect(m.text).toContain("Need them before the 20th.");
  });
});

describe("the deal's requirement", () => {
  it("lists every line with its part number and price, the destination, shipping and the cargo agent", () => {
    const t = exportRequirement(request);
    expect(t).toContain("International order request ZRX-REQ-000123. No payment taken");
    expect(t).toContain("2 × Lenovo ThinkPad E14 Gen 7 (21U2009MIG): AED 4489.00 each");
    expect(t).toContain("1 × HPE ProLiant DL380 (P52534): price on request");
    expect(t).toContain("Estimated product subtotal: AED 9213.00");
    expect(t).toContain("Destination: Al Khuwair, Way 3021, Muscat, 133, Oman");
    expect(t).toContain("Shipping: My own cargo agent in Dubai");
    expect(t).toContain("Cargo agent in Dubai: Gulf Cargo LLC, Ravi, +971 55 812 3344, Al Qusais, Dubai");
    expect(t).toContain("Business customer · Tax number: OM1100223344");
  });
});

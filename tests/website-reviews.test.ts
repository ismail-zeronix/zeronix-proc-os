import { describe, expect, it } from "vitest";
import { ratingSummary, reviewAuthor, reviewInputSchema, reviewToken, reviewTokenOrder, serviceInputSchema, sniffImage } from "@/lib/website/reviews-core";
import { reviewRequestEmail } from "@/lib/website/store-email-core";
import { cardBadges, savingAmount, savingPercent } from "../website/src/lib/badges";

const SECRET = "a-long-test-secret-value:site-review";

describe("review author", () => {
  it("shows a first name and an initial only", () => {
    expect(reviewAuthor("Ahmed Khan Al Mansoori")).toBe("Ahmed M.");
    expect(reviewAuthor("  aisha   khan ")).toBe("aisha K.");
    expect(reviewAuthor("Ravi")).toBe("Ravi");
    expect(reviewAuthor("   ")).toBe("Verified buyer");
  });
});

describe("review link token", () => {
  it("round-trips and stays the same each time", () => {
    const t = reviewToken(SECRET, 42);
    expect(t).toMatch(/^42\.[A-Za-z0-9_-]{24}$/);
    expect(reviewToken(SECRET, 42)).toBe(t);
    expect(reviewTokenOrder(SECRET, t)).toBe(42);
  });
  it("refuses a token for another order, another secret or a bad shape", () => {
    const t = reviewToken(SECRET, 42);
    expect(reviewTokenOrder(SECRET, t.replace(/^42/, "43"))).toBeNull();
    expect(reviewTokenOrder("another-secret-entirely", t)).toBeNull();
    expect(reviewTokenOrder(SECRET, "42.short")).toBeNull();
    expect(reviewTokenOrder(SECRET, "../../etc")).toBeNull();
    expect(reviewTokenOrder("", t)).toBeNull();
  });
});

describe("photo bytes", () => {
  const bytes = (...b: number[]) => new Uint8Array([...b, ...new Array(16).fill(0)]);
  it("knows JPEG, PNG and WebP by their bytes", () => {
    expect(sniffImage(bytes(0xff, 0xd8, 0xff, 0xe0))?.mime).toBe("image/jpeg");
    expect(sniffImage(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))?.mime).toBe("image/png");
    const webp = new Uint8Array([..."RIFF"].map((c) => c.charCodeAt(0)).concat([0, 0, 0, 0], [..."WEBP"].map((c) => c.charCodeAt(0)), [0, 0, 0, 0]));
    expect(sniffImage(webp)?.mime).toBe("image/webp");
  });
  it("refuses anything else (SVG, GIF, HTML)", () => {
    expect(sniffImage(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'></svg>"))).toBeNull();
    expect(sniffImage(new TextEncoder().encode("GIF89a................"))).toBeNull();
    expect(sniffImage(new TextEncoder().encode("<html><script>alert(1)</script>"))).toBeNull();
  });
});

describe("rating summary", () => {
  it("averages to one decimal and counts per star", () => {
    expect(ratingSummary([5, 4, 4, 1])).toEqual({ average: 3.5, count: 4, stars: [1, 0, 0, 2, 1] });
    expect(ratingSummary([])).toEqual({ average: 0, count: 0, stars: [0, 0, 0, 0, 0] });
    expect(ratingSummary([5, 9, 0]).count).toBe(1);
  });
});

describe("review form input", () => {
  const ok = { productId: 3, rating: 2, title: "", body: "Battery is weaker than I hoped.", photoIds: [] };
  it("takes a low rating like any other", () => {
    expect(reviewInputSchema.parse(ok).rating).toBe(2);
  });
  it("needs stars, a few words and at most 5 photos", () => {
    expect(() => reviewInputSchema.parse({ ...ok, rating: 0 })).toThrow();
    expect(() => reviewInputSchema.parse({ ...ok, rating: 6 })).toThrow();
    expect(() => reviewInputSchema.parse({ ...ok, body: "ok" })).toThrow();
    expect(() => reviewInputSchema.parse({ ...ok, photoIds: [1, 2, 3, 4, 5, 6] })).toThrow();
    expect(reviewInputSchema.parse({ ...ok, photoIds: [1, 2, 3, 4, 5] }).photoIds).toHaveLength(5);
  });
  it("service rating: 1 to 5, comment optional", () => {
    expect(serviceInputSchema.parse({ rating: 1, comment: "" }).rating).toBe(1);
    expect(() => serviceInputSchema.parse({ rating: 0, comment: "" })).toThrow();
  });
});

describe("card badges and savings", () => {
  it("works out % OFF without rounding a saving up", () => {
    expect(savingPercent("849", "1000")).toBe(15);
    expect(savingPercent("999.99", "1000")).toBe(0);
    expect(savingPercent("1000", "1000")).toBe(0);
    expect(savingPercent("1200", "1000")).toBe(0);
    expect(savingPercent("850", null)).toBe(0);
    expect(savingAmount("849.50", "1000")).toBe(150.5);
    expect(savingAmount("1000", "900")).toBe(0);
  });
  it("puts % OFF first, then the product's badges, then the campaign word, three at most", () => {
    const p = { price: "800", compareAtPrice: "1000", badges: [{ label: "Hot", color: "orange" as const }, { label: "New", color: "green" as const }] };
    expect(cardBadges(p).map((b) => b.label)).toEqual(["20% OFF", "Hot", "New"]);
    expect(cardBadges(p, "Christmas deal").map((b) => b.label)).toEqual(["20% OFF", "Hot", "New"]);
    expect(cardBadges({ price: "1000", compareAtPrice: null, badges: [] }, "Christmas deal").map((b) => b.label)).toEqual(["Christmas deal"]);
  });
});

describe("review request email", () => {
  const mail = reviewRequestEmail({ number: "WEB-00042", name: "Aisha Khan" }, [{ name: "HP ProBook 440 G11", image: "https://zeronixtech.com/media/7" }], "https://zeronixtech.com/review/42.abc", "https://zeronixtech.com");
  it("names the order, shows each product with its picture and the link", () => {
    expect(mail.subject).toContain("WEB-00042");
    expect(mail.html).toContain("HP ProBook 440 G11");
    expect(mail.html).toContain("https://zeronixtech.com/media/7");
    expect(mail.html).toContain("https://zeronixtech.com/review/42.abc");
    expect(mail.text).toContain("https://zeronixtech.com/review/42.abc");
    expect(mail.html).toContain("Hello Aisha");
  });
  it("offers no reward and asks every buyer, good or bad (Google review rules)", () => {
    expect(mail.html).not.toMatch(/discount|coupon|voucher|reward|free gift|% off/i);
    expect(mail.html).toMatch(/good or bad/i);
  });
});

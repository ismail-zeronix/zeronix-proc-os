import { describe, expect, it } from "vitest";
import { parseLogoDataUrl } from "@/lib/logo";
import {
  DEFAULT_BRAND,
  normalizeStyle,
  safeColor,
  safeUrl,
  signatureHtml,
  signatureText,
  type Brand,
  type Person,
} from "@/lib/signature";

const brand: Brand = {
  ...DEFAULT_BRAND,
  template: "classic",
  company: "Gulf Office",
  website: "www.example.com",
  address: "Office 101\nDubai, UAE",
  mainPhone: "+971 4 111 1111",
  hasLogo: true,
  disclaimer: "Confidential.",
};
const person: Person = { name: "Salim H", jobTitle: "Sales Manager", phone: "", mobile: "+971 50 123 4567", email: "salim@example.com" };

describe("signatureHtml", () => {
  it("includes the person, company details and the logo image", () => {
    const html = signatureHtml(brand, person, "cid:company-logo");
    expect(html).toContain("Salim H");
    expect(html).toContain("Sales Manager");
    expect(html).toContain('src="cid:company-logo"');
    expect(html).toContain("mailto:salim@example.com");
    expect(html).toContain("tel:+971501234567");
    expect(html).toContain('href="https://www.example.com"');
    expect(html).toContain("Office 101<br>Dubai, UAE");
    expect(html).toContain("Confidential.");
  });

  it("puts the logo where the layout says", () => {
    const at = (layout: Brand["layout"]) => {
      const html = signatureHtml({ ...brand, layout }, person, "cid:x");
      return { logo: html.indexOf("<img"), name: html.indexOf("Salim H") };
    };
    expect(at("left").logo).toBeLessThan(at("left").name);
    expect(at("top").logo).toBeLessThan(at("top").name);
    expect(at("right").logo).toBeGreaterThan(at("right").name);
    expect(at("below").logo).toBeGreaterThan(at("below").name);
  });

  it("falls back to a text mark without a logo, and to the main phone without personal numbers", () => {
    const html = signatureHtml({ ...brand, hasLogo: false }, { ...person, mobile: "" }, "cid:x");
    expect(html).not.toContain("<img");
    expect(html).toContain("GULF OFFICE");
    expect(html).toContain("tel:+97141111111");
  });

  it("escapes everything typed by users, so a name cannot inject markup", () => {
    const evil: Person = { ...person, name: '<script>alert(1)</script>"x', jobTitle: "<img src=x onerror=alert(1)>" };
    const html = signatureHtml({ ...brand, company: "<b>Z</b>", address: "<i>a</i>" }, evil, 'x" onerror="alert(1)');
    expect(html).not.toContain("<script");
    expect(html).not.toContain("<b>Z</b>");
    expect(html).not.toContain("<i>a</i>");
    expect(html).not.toMatch(/<img src=x/);
    expect(html).not.toContain('onerror="alert(1)">');
  });

  it("does not turn a javascript: website into a link", () => {
    const html = signatureHtml({ ...brand, website: "javascript:alert(1)" }, person, "cid:x");
    expect(html).not.toContain("javascript:");
  });
});

const SAMPLE: Partial<Brand> = {
  template: "corporate",
  company: "GULF OFFICE SUPPLIES LLC",
  tagline: "Your Trusted Partner for the Office",
  services: "Furniture | Stationery | Printing",
  partners: "Authorized Business Partners: Acme • Globex",
  contactHeading: "Contact Us",
  address: "Office 12, Al Khuwair, Muscat, Oman",
  mainPhone: "+968 2400 0000 | +968 9000 0000",
  emails: "sales@example.com | info@example.com",
  website: "www.example.com",
  slogan: "Everything your office needs.",
  disclaimer: "Confidentiality Notice: This email is intended solely for the designated recipient(s).",
  greenNote: "🌱 Think Green — Please consider the environment before printing this email.",
};

describe("corporate template", () => {
  const corp: Brand = { ...DEFAULT_BRAND, ...SAMPLE, hasLogo: false };

  it("follows the company structure: header, line, Contact Us, slogan, notice, green note", () => {
    const html = signatureHtml(corp, person, "");
    const order = [
      "Salim H",
      "GULF OFFICE SUPPLIES LLC",
      "Your Trusted Partner",
      "Furniture | Stationery",
      "<b>Authorized Business Partners:</b>",
      "border-top:2px solid #2a78d6",
      "text-decoration:underline",
      "Contact Us",
      "Office 12, Al Khuwair",
      "tel:+96824000000",
      "tel:+96890000000",
      "mailto:sales@example.com",
      "mailto:info@example.com",
      "https://www.example.com",
      "Everything your office",
      "<b>Confidentiality Notice:</b>",
      "Think Green",
    ].map((x) => html.indexOf(x));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("uses the chosen line weight, style and colour, and drops the line at 0", () => {
    expect(signatureHtml({ ...corp, lineWeight: 5, lineStyle: "dashed", lineColor: "#ff0000" }, person, "")).toContain(
      "border-top:5px dashed #ff0000",
    );
    expect(signatureHtml({ ...corp, lineWeight: 0 }, person, "")).not.toContain("border-top");
    expect(signatureHtml({ ...corp, footerLine: true }, person, "").match(/border-top/g)).toHaveLength(2);
  });

  it("can hide the sender block", () => {
    expect(signatureHtml({ ...corp, showPerson: false }, person, "")).not.toContain("Salim H");
  });

  it("builds a matching plain-text version", () => {
    const t = signatureText(corp, person);
    expect(t).toContain("Contact Us");
    expect(t).toContain("T: +968 2400 0000 | +968 9000 0000");
    expect(t).toContain("E: sales@example.com | info@example.com");
    expect(t).toContain("W: www.example.com");
  });

  it("cleans bad style values before they reach inline styles", () => {
    const s = normalizeStyle({ lineWeight: 99, lineStyle: "groove;x", lineColor: "red;x", font: "comic", fontSize: "abc", template: 1 });
    expect(s.lineWeight).toBe(8);
    expect(s.lineStyle).toBe("solid");
    expect(s.lineColor).toBe("");
    expect(s.font).toBe("arial");
    expect(s.fontSize).toBe(13);
    expect(s.template).toBe("corporate");
    const html = signatureHtml({ ...corp, lineColor: "red;background:url(x)" as string, services: "<b>x</b>" }, person, "");
    expect(html).not.toContain("url(x)");
    expect(html).not.toContain("<b>x</b>");
  });
});

describe("helpers", () => {
  it("safeUrl adds https and rejects other schemes", () => {
    expect(safeUrl("example.com")).toBe("https://example.com");
    expect(safeUrl("http://example.com")).toBe("http://example.com");
    expect(safeUrl("javascript:alert(1)")).toBe("");
    expect(safeUrl("ftp://x")).toBe("");
    expect(safeUrl("  ")).toBe("");
  });

  it("safeColor only lets hex colours into inline styles", () => {
    expect(safeColor("#2a78d6")).toBe("#2a78d6");
    expect(safeColor("#abc")).toBe("#abc");
    expect(safeColor("red; background:url(x)")).toBe(DEFAULT_BRAND.color);
  });

  it("builds a plain-text signature", () => {
    const t = signatureText(brand, person);
    expect(t).toContain("Salim H");
    expect(t).toContain("M +971 50 123 4567");
    expect(t).toContain("example.com");
  });
});

describe("parseLogoDataUrl", () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]).toString("base64");

  it("accepts a real PNG", () => {
    expect(parseLogoDataUrl(`data:image/png;base64,${png}`).mime).toBe("image/png");
  });

  it("rejects SVG, other types and non-images", () => {
    expect(() => parseLogoDataUrl("data:image/svg+xml;base64,PHN2Zz4=")).toThrow(/PNG, JPG or WebP/);
    expect(() => parseLogoDataUrl("data:text/html;base64,PGI+")).toThrow(/PNG, JPG or WebP/);
    expect(() => parseLogoDataUrl("not a data url")).toThrow();
  });

  it("rejects a file whose header does not match its claimed type", () => {
    expect(() => parseLogoDataUrl(`data:image/jpeg;base64,${png}`)).toThrow(/not really/);
  });

  it("rejects an image over 400 KB", () => {
    const big = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(401 * 1024)]).toString("base64");
    expect(() => parseLogoDataUrl(`data:image/png;base64,${big}`)).toThrow(/400 KB/);
  });
});

import { describe, expect, it } from "vitest";
import { isEmail, parseRecipients, textToHtml } from "@/lib/recipients";

describe("parseRecipients", () => {
  it("splits on commas, semicolons and new lines, and reads Name <email>", () => {
    const { ok, bad } = parseRecipients("a@x.com, Bob Smith <b@x.com>; c@x.com\nd@x.com");
    expect(bad).toEqual([]);
    expect(ok.map((r) => r.email)).toEqual(["a@x.com", "b@x.com", "c@x.com", "d@x.com"]);
    expect(ok[1].name).toBe("Bob Smith");
  });

  it("keeps a comma inside a quoted name", () => {
    const { ok } = parseRecipients('"Khan, Ahmed" <ahmed@abc.test>, z@x.com');
    expect(ok).toHaveLength(2);
    expect(ok[0]).toEqual({ name: "Khan, Ahmed", email: "ahmed@abc.test" });
  });

  it("reports addresses that are not valid instead of dropping them silently", () => {
    const { ok, bad } = parseRecipients("a@x.com, not-an-email, b@, @c.com");
    expect(ok.map((r) => r.email)).toEqual(["a@x.com"]);
    expect(bad).toEqual(["not-an-email", "b@", "@c.com"]);
  });

  it("removes duplicates ignoring case and rejects header-injection attempts", () => {
    expect(parseRecipients("A@x.com, a@X.com").ok).toHaveLength(1);
    expect(parseRecipients("a@x.com\r\nBcc: evil@x.com").ok.map((r) => r.email)).toEqual(["a@x.com"]);
    expect(isEmail("a@x.com\nBcc: y@z.com")).toBe(false);
  });

  it("returns nothing for an empty field", () => {
    expect(parseRecipients("  ")).toEqual({ ok: [], bad: [] });
  });
});

describe("textToHtml", () => {
  it("escapes HTML and keeps line breaks", () => {
    const h = textToHtml("Hi <b>there</b> & welcome\nSecond line");
    expect(h).toContain("Hi &lt;b&gt;there&lt;/b&gt; &amp; welcome<br>");
    expect(h).toContain("Second line");
    expect(h).not.toContain("<b>");
  });
});

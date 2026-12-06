import { describe, expect, it } from "vitest";
import { FIRST_PAUSE_MS, MAX_PAUSE_MS, MAX_PICTURES, judge, pauseMs, readState, retryAfterMs, withJitter } from "@/lib/website/picture-queue-core";
import { galleryLinks } from "@/lib/website/listing-import";

const h = (o: Record<string, string> = {}) => ({ get: (k: string) => o[k.toLowerCase()] ?? null });

describe("picture queue rules", () => {
  it("treats a Cloudflare browser check as a refusal, never as an error to retry", () => {
    expect(judge(403, h({ "cf-mitigated": "challenge" }))).toMatchObject({ kind: "refused", reason: expect.stringContaining("Cloudflare") });
    expect(judge(503, h({ "cf-mitigated": "challenge" })).kind).toBe("refused");
  });

  it("sorts other answers into refused, retry and give up", () => {
    expect(judge(200, h()).kind).toBe("ok");
    expect(judge(429, h({ "retry-after": "120" }))).toEqual({ kind: "refused", reason: expect.any(String), retryAfterMs: 120_000 });
    expect(judge(403, h()).kind).toBe("refused");
    expect(judge(404, h()).kind).toBe("give-up");
    expect(judge(500, h()).kind).toBe("retry");
    expect(judge(503, h()).kind).toBe("retry");
    expect(judge(503, h({ "retry-after": "60" })).kind).toBe("refused");
  });

  it("reads Retry-After as seconds or a date", () => {
    const now = Date.parse("2026-12-06T10:00:00Z");
    expect(retryAfterMs("30", now)).toBe(30_000);
    expect(retryAfterMs("Sun, 06 Dec 2026 10:05:00 GMT", now)).toBe(300_000);
    expect(retryAfterMs("soon", now)).toBeNull();
    expect(retryAfterMs(null, now)).toBeNull();
  });

  it("doubles the pause with each refusal in a row, up to 12 hours, longer only when the shop asks", () => {
    expect(pauseMs(1)).toBe(FIRST_PAUSE_MS);
    expect(pauseMs(2)).toBe(2 * FIRST_PAUSE_MS);
    expect(pauseMs(3)).toBe(4 * FIRST_PAUSE_MS);
    expect(pauseMs(50)).toBe(MAX_PAUSE_MS);
    expect(pauseMs(1, 5 * 3600_000)).toBe(5 * 3600_000);
    expect(pauseMs(1, 60_000)).toBe(FIRST_PAUSE_MS);
    expect(pauseMs(1, 99 * 3600_000)).toBe(24 * 3600_000);
  });

  it("adds jitter within the range", () => {
    expect(withJitter(1000, 500, () => 0)).toBe(1000);
    expect(withJitter(1000, 500, () => 0.999)).toBe(1500);
  });

  it("reads a stored state defensively", () => {
    expect(readState(undefined)).toEqual({ pausedUntil: null, reason: "", refusals: 0, nextAt: null });
    expect(readState({ pausedUntil: "2026-12-06T10:00:00.000Z", reason: "x", refusals: 2, nextAt: "nope" })).toEqual({ pausedUntil: "2026-12-06T10:00:00.000Z", reason: "x", refusals: 2, nextAt: null });
  });

  it("keeps at most 4 gallery pictures", () => {
    const html = Array.from({ length: 9 }, (_, i) => `<a class="lightbox-opener" href="https://cdn.example/p/${i}-hi.jpg"></a>`).join("");
    expect(galleryLinks(html, MAX_PICTURES)).toHaveLength(4);
    expect(MAX_PICTURES).toBe(4);
  });
});

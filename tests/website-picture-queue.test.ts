import { describe, expect, it } from "vitest";
import { FIRST_PAUSE_MS, MAX_PAUSE_MS, MAX_PICTURES, judge, nextLook, pauseMs, readState, retryAfterMs, withJitter } from "@/lib/website/picture-queue-core";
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

  it("asks the server only while the queue moves: never while paused, finished or idle", () => {
    const now = Date.parse("2026-12-06T10:00:00Z");
    const base = { total: 62, done: 0, failed: 0, waiting: 62, failedAll: 0, current: null, pausedUntil: null, reason: "", nextAt: null };
    const at = (min: number) => new Date(now + min * 60_000).toISOString();
    // cooling off after a Cloudflare check: silent until Retry
    expect(nextLook({ ...base, pausedUntil: at(30), nextAt: at(2) }, now)).toBeNull();
    expect(nextLook({ ...base, waiting: 0 }, now)).toBeNull();
    // downloading: every few seconds, even if a pause is on record
    expect(nextLook({ ...base, current: { productId: 1, name: "x", pictures: 1, found: 4 }, pausedUntil: at(30) }, now)).toBe(4000);
    // between products: once, just after the gap
    expect(nextLook({ ...base, nextAt: at(2) }, now)).toBe(2 * 60_000 + 5_000);
    expect(nextLook({ ...base, nextAt: at(60) }, now)).toBe(5 * 60_000);
    // the pause is over or just lifted by Retry: look again soon
    expect(nextLook({ ...base, pausedUntil: at(-1) }, now)).toBe(15_000);
  });

  it("keeps at most 4 gallery pictures", () => {
    const html = Array.from({ length: 9 }, (_, i) => `<a class="lightbox-opener" href="https://cdn.example/p/${i}-hi.jpg"></a>`).join("");
    expect(galleryLinks(html, MAX_PICTURES)).toHaveLength(4);
    expect(MAX_PICTURES).toBe(4);
  });
});

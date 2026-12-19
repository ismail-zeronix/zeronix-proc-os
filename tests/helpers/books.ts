import { expect } from "vitest";

/** Ends a suite that posted papers: the nightly checks (lib/ledger/checks.ts) find nothing wrong with its books. */
export async function booksAgree(orgId: number, but: string[] = []): Promise<void> {
  const C = await import("@/lib/ledger/checks");
  const { start, checks } = await C.booksChecks(orgId);
  expect(start).toBeTruthy();
  expect(C.booksOff(checks).filter((c) => !but.includes(c.key))).toEqual([]);
}

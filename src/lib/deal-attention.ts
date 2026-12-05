/**
 * Why an open deal needs someone ("Needs attention", Close-style smart view; red "quiet" chip, Pipedrive rotting).
 * Pure, so the list, the feed and the tests agree; lib/sales-data.ts needsAttentionSql is the same rule in SQL.
 */
export type AttentionReason = "no_step" | "late" | "quiet" | "no_value" | "no_close";

export const ATTENTION_LABEL: Record<AttentionReason, string> = {
  no_step: "No next step",
  late: "Next step late",
  quiet: "Gone quiet",
  no_value: "No value",
  no_close: "No close date",
};

export function attentionOf(
  d: { stage: string; followUpAt: Date | string | null; nextStep: string; lastActivityAt: Date | string | null; createdAt: Date | string; valueAed: number | null; expectedClose: string | null },
  quietDays: number,
  now = Date.now(),
): AttentionReason[] {
  if (d.stage === "won" || d.stage === "lost") return [];
  const out: AttentionReason[] = [];
  const when = d.followUpAt ? new Date(d.followUpAt).getTime() : 0;
  if (!when || !d.nextStep) out.push("no_step");
  else if (when < now) out.push("late");
  if (now - new Date(d.lastActivityAt ?? d.createdAt).getTime() > quietDays * 86_400_000) out.push("quiet");
  if ((d.stage === "quoted" || d.stage === "negotiation") && !(Number(d.valueAed) > 0)) out.push("no_value");
  if (d.stage === "negotiation" && !d.expectedClose) out.push("no_close");
  return out;
}

/** Whole days since anything was logged on the deal (or since it was made). */
export function quietFor(d: { lastActivityAt: Date | string | null; createdAt: Date | string }, now = Date.now()): number {
  const last = new Date(d.lastActivityAt ?? d.createdAt).getTime();
  return Math.floor((now - last) / 86_400_000);
}

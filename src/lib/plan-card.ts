import "server-only";
import { count, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { orgPlan } from "@/lib/access/plan";
import { billingState, supportEmail, TRIAL_DAYS } from "@/lib/billing";
import { dubaiToday } from "@/lib/dates";
import { FIRST_PACKAGES } from "@/modules/packages";

/** The subscription card at the foot of the menu, for the owner and admins. */
export interface PlanCard {
  plan: "trial" | "paid";
  /** "Trade" */
  name: string;
  /** Days left (negative once past); null = no end date. */
  daysLeft: number | null;
  /** The length of the period the bar measures (the trial), or null to show no bar. */
  totalDays: number | null;
  /** "Trial ends 10 Jan 2027 (12 days)" */
  label: string;
  tone: "ok" | "warn" | "bad";
  people: number;
  limit: number | null;
  /** Where "Choose a plan" / "Renew" goes. */
  contact: string;
}

/**
 * Whether the card shows, and what it says: always during a trial, and for a paid plan in its last two weeks or once
 * past. A free company, or a paid one with time left, gets no card (the menu stays quiet).
 */
export async function planCard(orgId: number): Promise<PlanCard | null> {
  const [[org], plan, [people]] = await Promise.all([
    db.select({ plan: schema.organizations.plan, trialEndsOn: schema.organizations.trialEndsOn, paidUntil: schema.organizations.paidUntil }).from(schema.organizations).limit(1),
    orgPlan(orgId),
    db.select({ n: count() }).from(schema.users).where(eq(schema.users.isActive, true)),
  ]);
  if (!org || org.plan === "free") return null;
  const s = billingState(org, dubaiToday());
  if (org.plan === "paid" && (s.daysLeft === null || s.daysLeft > 14)) return null;
  const name = FIRST_PACKAGES.find((p) => p.key === plan.package)?.name ?? (plan.package ? plan.package[0].toUpperCase() + plan.package.slice(1) : "");
  return {
    plan: org.plan === "paid" ? "paid" : "trial",
    name,
    daysLeft: s.daysLeft,
    totalDays: org.plan === "trial" && s.daysLeft !== null ? Math.max(TRIAL_DAYS, s.daysLeft) : null,
    label: s.label,
    tone: s.tone,
    people: Number(people?.n ?? 0),
    limit: plan.userLimit,
    contact: `mailto:${supportEmail()}`,
  };
}

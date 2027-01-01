import "server-only";
import { eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { dubaiToday } from "@/lib/dates";
import { pickRecipients } from "./outreach-rules";
import { capOn } from "./sending";

/** What the campaign chat calls a prospect without an industry yet. */
export const UNSORTED = "Not sorted yet";

/**
 * Qualified for a cold campaign: at least one confirmed email (company inbox or a person's, never a guess), not
 * already being emailed, and not converted, disqualified, replied, snoozed, or an existing customer's bridge row
 * (prospectIdsForCustomers) — those are only ever enrolled by explicit choice, never picked up here. The do-not-contact
 * list and the CRM are checked again when they are added.
 */
const QUALIFIED = sql`c.status NOT IN ('converted','disqualified','replied','not_now','in_sequence','customer')
  AND NOT EXISTS (SELECT 1 FROM outreach_enrollments e WHERE e.company_id = c.id AND e.status IN ('writing','draft','active','paused'))
  AND (c.email <> '' OR EXISTS (SELECT 1 FROM prospect_people p WHERE p.company_id = c.id AND p.email <> '' AND p.email_status <> 'guess'))`;

/** A prospect that has something real to personalize with: a written hook, or a recorded signal. */
const PERSONALIZED = sql`(c.personal_line <> '' OR EXISTS (SELECT 1 FROM prospect_signals s WHERE s.company_id = c.id))`;

/** Qualified prospects per industry, most first. */
export async function industryCounts() {
  const rows = await db.execute<{ industry: string; total: number; ready: number; personalized: number }>(sql`
    SELECT coalesce(nullif(c.industry, ''), ${UNSORTED}) AS industry, count(*)::int AS total, count(*) FILTER (WHERE c.status = 'ready')::int AS ready,
      count(*) FILTER (WHERE ${PERSONALIZED})::int AS personalized
    FROM prospect_companies c WHERE ${QUALIFIED}
    GROUP BY 1 ORDER BY 2 DESC`);
  return rows.rows.map((r) => ({ industry: r.industry, total: Number(r.total), ready: Number(r.ready), personalized: Number(r.personalized) }));
}

export interface Pick {
  industry: string;
  /** How many, best first (Ready ones, then by score); 0 = all. */
  take: number;
  onlyReady: boolean;
  /** Only prospects with a personal line or a recorded signal (real personalization, not a generic template). */
  onlyPersonalized: boolean;
}

/** The prospects a pick covers, best first. */
export async function pickedIds(p: Pick, limit = 500): Promise<number[]> {
  const industry = p.industry === UNSORTED ? "" : p.industry;
  const rows = await db.execute<{ id: number }>(sql`
    SELECT c.id FROM prospect_companies c
    WHERE ${QUALIFIED} AND c.industry = ${industry} ${p.onlyReady ? sql`AND c.status = 'ready'` : sql``} ${p.onlyPersonalized ? sql`AND ${PERSONALIZED}` : sql``}
    ORDER BY (c.status = 'ready') DESC, c.score DESC, c.id
    LIMIT ${Math.min(limit, p.take > 0 ? p.take : limit)}`);
  return rows.rows.map((r) => Number(r.id));
}

/** Who each picked prospect would be emailed at (To and Cc), for the chat to show before anything is created. */
export async function recipientsFor(ids: number[]) {
  if (!ids.length) return [];
  const [companies, people] = await Promise.all([
    db.select({ id: schema.prospectCompanies.id, name: schema.prospectCompanies.name, email: schema.prospectCompanies.email, status: schema.prospectCompanies.status }).from(schema.prospectCompanies).where(inArray(schema.prospectCompanies.id, ids)),
    db.select().from(schema.prospectPeople).where(inArray(schema.prospectPeople.companyId, ids)),
  ]);
  const order = new Map(ids.map((id, i) => [id, i]));
  return companies
    .sort((a, b) => order.get(a.id)! - order.get(b.id)!)
    .map((c) => {
      const r = pickRecipients(c.email, people.filter((p) => p.companyId === c.id));
      return { companyId: c.id, name: c.name, ready: c.status === "ready", to: r?.to ?? "", cc: r?.cc ?? [], personId: r?.personId ?? null, personName: r?.personName ?? "" };
    });
}

export interface CustomerRow {
  companyId: number;
  name: string;
  to: string;
  cc: string[];
  /** False when neither the company nor any contact has an email on file: shown, but nothing can be sent to them yet. */
  hasEmail: boolean;
}

/** Every CRM customer, with who they'd be emailed at (same To/Cc rule as a prospect: the decision maker, else the company inbox, everyone else on Cc). */
export async function customerAudience(): Promise<CustomerRow[]> {
  const [companies, allContacts] = await Promise.all([
    db.select({ id: schema.companies.id, name: schema.companies.name, email: schema.companies.email }).from(schema.companies).where(eq(schema.companies.isCustomer, true)),
    db.select({ id: schema.contacts.id, companyId: schema.contacts.companyId, name: schema.contacts.name, email: schema.contacts.email, isDecisionMaker: schema.contacts.isDecisionMaker }).from(schema.contacts),
  ]);
  return companies
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((c) => {
      const people = allContacts
        .filter((p) => p.companyId === c.id)
        .map((p) => ({ id: p.id, name: p.name, email: p.email, emailStatus: "verified", isPrimary: false, roleKind: p.isDecisionMaker ? "decision" : "influencer" }));
      const r = pickRecipients(c.email, people);
      return { companyId: c.id, name: c.name, to: r?.to ?? "", cc: r?.cc ?? [], hasEmail: !!r?.to };
    });
}

/** The sending mailboxes and how many emails a day they can send now (warm-up limits), for the chat's time estimate. */
export async function sendingCapacity() {
  const rows = await db.select().from(schema.outreachMailboxes).where(eq(schema.outreachMailboxes.enabled, true));
  const today = dubaiToday();
  const ready = rows.filter((m) => m.lastTestOk);
  return {
    mailboxes: ready.map((m) => ({ email: m.email, perDay: capOn(m, today), window: `${m.windowStart}-${m.windowEnd}`, days: m.sendDays })),
    perDay: ready.reduce((n, m) => n + capOn(m, today), 0),
    notTested: rows.length - ready.length,
    windowStart: ready[0]?.windowStart ?? "09:00",
  };
}

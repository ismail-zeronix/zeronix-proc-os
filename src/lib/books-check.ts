import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { peopleWhoCan } from "@/lib/access/people";
import { booksChecks, booksOff } from "@/lib/ledger/checks";
import { money } from "@/lib/money";
import { notify, resolveExcept } from "@/lib/notifications";
import { companyBook, currentOrgId, orgProfile } from "@/lib/org";
import { notifyPlatform } from "@/lib/platform-notify";

const C = schema.booksChecks;
const RULE = "books_check";

/** The last nightly result of this company, or null before the first night. */
export async function lastBooksCheck() {
  const [r] = await db.select().from(C).where(eq(C.organizationId, await currentOrgId()));
  return r ?? null;
}

/**
 * The night's look at one company's books (run inside runAsOrg by worker/books.ts): the checks of lib/ledger/checks.ts,
 * kept for the platform console. When something does not agree, the people who set up the books get one alert in the bell
 * and the platform one email; the alert goes away by itself the night everything agrees again.
 * Returns null when it was already done today or the books have not started.
 */
export async function checkBooks(today: string): Promise<{ off: number } | null> {
  const orgId = await currentOrgId();
  const before = await lastBooksCheck();
  if (before && before.day >= today) return null;
  const first = await booksChecks(orgId, today);
  if (!first.start) return null;
  // a paper saved while we were counting: look again before anyone is woken up
  const { checks } = booksOff(first.checks).length ? await booksChecks(orgId, today) : first;
  const off = booksOff(checks);
  const offSince = off.length ? (before?.offSince ?? today) : null;
  const row = { day: today, checkedAt: new Date(), off: off.length, offSince, checks };
  await db
    .insert(C)
    .values({ ...row, organizationId: orgId })
    .onConflictDoUpdate({ target: C.organizationId, set: row });

  if (!off.length) {
    await resolveExcept(RULE, new Set());
    return { off: 0 };
  }
  const book = await companyBook();
  const told = await peopleWhoCan("books.edit");
  await notify({
    userIds: told.map((p) => p.id),
    kind: "system",
    rule: RULE,
    priority: "high",
    title: off.length === 1 ? `The books do not agree: ${off[0].label}` : `The books do not agree in ${off.length} places`,
    body: off.map((c) => `${c.label}: off by ${money(Math.abs(c.difference), book)}`).join(". "),
    link: "/month-end",
    key: `${RULE}:${offSince}`,
  });
  if (!before?.offSince) {
    const org = await orgProfile(orgId);
    await notifyPlatform(`${org.name}: the books do not agree`, [`${org.name} (#${orgId}), checked ${today}:`, ...off.map((c) => `${c.label}: off by ${money(Math.abs(c.difference), book)}`)], `/platform/tenants/${orgId}`);
  }
  return { off: off.length };
}

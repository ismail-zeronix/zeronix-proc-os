import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { waitingByMaker } from "@/lib/inventory/waiting";

export interface LooseEnd {
  key: string;
  count: number;
  text: string;
  href: string;
}

const DRAFTS: Record<string, { one: string; many: string; href: string }> = {
  quote: { one: "1 quote not finished", many: "n quotes not finished", href: "/quotes" },
  invoice: { one: "1 invoice not finished", many: "n invoices not finished", href: "/invoices" },
  bill: { one: "1 bill not finished", many: "n bills not finished", href: "/bills" },
  po: { one: "1 purchase order not finished", many: "n purchase orders not finished", href: "/purchase-orders" },
};
const say = (n: number, one: string, many: string) => (n === 1 ? one : many.replace("n ", `${n} `));

/**
 * One person's own loose ends, to clear before they leave: papers they started and did not finish, what they sold that
 * still has no supplier bill, and the items they added on a document that nobody has checked yet. Worked out from the
 * records each time; nothing is stored. `checker`: they look after the items, so every new item to check is theirs too.
 */
export async function looseEnds(userId: number, opts: { checker?: boolean; sellFirst?: boolean } = {}): Promise<LooseEnd[]> {
  const [drafts, items, waiting] = await Promise.all([
    db.execute<{ kind: string; n: number }>(sql`SELECT kind, count(*)::int AS n FROM doc_drafts WHERE user_id = ${userId} GROUP BY kind`),
    db.execute<{ mine: number; all: number }>(sql`SELECT count(*) FILTER (WHERE created_by = ${userId})::int AS mine, count(*)::int AS all FROM items WHERE checked_at IS NULL AND is_active`),
    opts.sellFirst ? waitingByMaker(userId) : Promise.resolve(0),
  ]);
  const out: LooseEnd[] = [];
  if (waiting) out.push({ key: "toBill", count: waiting, text: say(waiting, "1 line you sold has no supplier bill", "n lines you sold have no supplier bill"), href: "/sold-to-bill" });
  const check = Number(opts.checker ? items.rows[0]?.all : items.rows[0]?.mine) || 0;
  if (check) out.push({ key: "items", count: check, text: opts.checker ? say(check, "1 new item to check for a twin", "n new items to check for a twin") : say(check, "1 item you added waits to be checked", "n items you added wait to be checked"), href: "/items?view=check" });
  for (const d of drafts.rows) {
    const w = DRAFTS[d.kind];
    if (w && d.n) out.push({ key: `draft-${d.kind}`, count: Number(d.n), text: say(Number(d.n), w.one, w.many), href: w.href });
  }
  return out;
}

/**
 * At the end of the working day: one bell line for each person who still has loose ends ("3 things to clear before you
 * leave"), and yesterday's line closed. Returns how many people were told.
 */
export async function sendClearReminders(today: string): Promise<number> {
  const { notify, resolveExcept } = await import("@/lib/notifications");
  const { sellsFirst } = await import("@/lib/inventory/sell-first");
  const first = await sellsFirst();
  const people = await db.execute<{ id: number }>(sql`SELECT id FROM users WHERE is_active`);
  const keep = new Set<string>();
  const key = `clear-${today}`;
  let told = 0;
  for (const p of people.rows) {
    const ends = await looseEnds(p.id, { sellFirst: first });
    if (!ends.length) continue;
    const n = ends.reduce((s, e) => s + e.count, 0);
    await notify({ userIds: [p.id], kind: "system", rule: "clear_before_leave", priority: "normal", title: `${n} thing${n === 1 ? "" : "s"} to clear before you leave`, body: ends.map((e) => e.text).join(" · "), link: "/", key });
    keep.add(`${p.id}|${key}`);
    told++;
  }
  await resolveExcept("clear_before_leave", keep);
  return told;
}

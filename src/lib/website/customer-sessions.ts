import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, gt, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { siteDb, siteSchema } from "@/db/site";
import { describeDevice } from "@/lib/webchat/device";
import { locateIp } from "@/lib/webchat/geo";
import { SESSION_IDLE_DAYS, SESSION_MAX_DAYS, sessionOpen } from "./store-core";

/**
 * Shop customers' sign-ins (2026-12-08). The site's cookie holds a random token; only its hash is kept here. Every order
 * and account call checks the row, so a session ended in Website › Customers stops working at once; pages still open in
 * the customer's browser notice within a minute (website session-watch.tsx) and reload.
 */

const C = siteSchema.siteCustomers;
const T = siteSchema.siteSessions;
const O = siteSchema.siteOrders;

const hash = (token: string) => createHash("sha256").update(token).digest("hex");
/** "Last seen" is written at most this often. */
const SEEN_EVERY_MS = 5 * 60_000;

/** A new signed-in browser; returns the token for its cookie. The place is looked up in the background. */
export async function startSession(customerId: number, from: { ip: string; ua: string }): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const d = from.ua ? describeDevice(from.ua) : null;
  const [row] = await siteDb
    .insert(T)
    .values({ customerId, tokenHash: hash(token), device: d ? [d.type, d.model, d.os, d.browser].filter(Boolean).join(" · ") : "" })
    .returning({ id: T.id });
  void locateIp(from.ip)
    .then((geo) => geo && siteDb.update(T).set({ country: geo.country ?? "", city: geo.city ?? "" }).where(eq(T.id, row.id)))
    .catch(() => undefined);
  return token;
}

export type SessionCheck = { open: true; customerId: number } | { open: false; /** Ended by us or from another device: the browser says so. */ ended: boolean };

/** Where a cookie's token stands; an open session is renewed by the visit. */
export async function checkSession(token: string | null): Promise<SessionCheck> {
  if (!token || !/^[\w-]{43}$/.test(token)) return { open: false, ended: false };
  const [s] = await siteDb.select().from(T).where(eq(T.tokenHash, hash(token)));
  if (!s || !sessionOpen(s)) return { open: false, ended: s?.endReason === "staff" || s?.endReason === "all" };
  if (Date.now() - s.lastSeenAt.getTime() > SEEN_EVERY_MS) await siteDb.update(T).set({ lastSeenAt: new Date() }).where(and(eq(T.id, s.id), isNull(T.endedAt)));
  return { open: true, customerId: s.customerId };
}

/** The customer id behind a token the site passed on (x-customer-token), or null. */
export async function customerFromToken(token: string | null): Promise<number | null> {
  const s = await checkSession(token);
  return s.open ? s.customerId : null;
}

/** Sign out: this browser, or every device of the customer (this one quietly, the others are told). */
export async function signOut(token: string | null, everywhere: boolean): Promise<void> {
  const s = await checkSession(token);
  if (!s.open) return;
  await siteDb.update(T).set({ endedAt: new Date(), endReason: "logout" }).where(eq(T.tokenHash, hash(token!)));
  if (everywhere) await siteDb.update(T).set({ endedAt: new Date(), endReason: "all" }).where(and(eq(T.customerId, s.customerId), isNull(T.endedAt)));
}

/** Website › Customers: ends one device, or all of them when `sessionId` is null. Returns how many were signed in. */
export async function endSessions(customerId: number, sessionId: number | null, userId: number): Promise<number> {
  const rows = await siteDb
    .update(T)
    .set({ endedAt: new Date(), endReason: "staff", endedBy: userId })
    .where(and(eq(T.customerId, customerId), isNull(T.endedAt), sessionId === null ? undefined : eq(T.id, sessionId)))
    .returning({ id: T.id });
  return rows.length;
}

// ---------- Website › Customers ----------

const days = (n: number) => new Date(Date.now() - n * 86400_000);

export async function listCustomers(q: string, page: number, size: number) {
  const like = `%${q.trim().replace(/[\\%_]/g, "\\$&")}%`;
  const where = q.trim() ? or(ilike(C.email, like), ilike(C.name, like), ilike(C.phone, like), ilike(C.company, like)) : undefined;
  const seen = sql`coalesce((select max(s.last_seen_at) from site_sessions s where s.customer_id = "site_customers"."id"), ${C.lastLoginAt}, ${C.createdAt})`;
  const [rows, [{ n }]] = await Promise.all([
    siteDb
      .select({ id: C.id, email: C.email, name: C.name, phone: C.phone, company: C.company, trn: C.trn, createdAt: C.createdAt, lastLoginAt: C.lastLoginAt })
      .from(C)
      .where(where)
      .orderBy(desc(seen), desc(C.id))
      .limit(size)
      .offset((page - 1) * size),
    siteDb.select({ n: sql<number>`count(*)::int` }).from(C).where(where),
  ]);
  const ids = rows.map((r) => r.id);
  if (!ids.length) return { rows: [], total: n };
  const [sessions, orders] = await Promise.all([
    siteDb
      .select({ id: T.id, customerId: T.customerId, device: T.device, country: T.country, city: T.city, createdAt: T.createdAt, lastSeenAt: T.lastSeenAt })
      .from(T)
      .where(and(inArray(T.customerId, ids), isNull(T.endedAt), gt(T.lastSeenAt, days(SESSION_IDLE_DAYS)), gt(T.createdAt, days(SESSION_MAX_DAYS))))
      .orderBy(desc(T.lastSeenAt)),
    siteDb
      .select({ customerId: O.customerId, n: sql<number>`count(*)::int`, total: sql<string>`coalesce(sum(${O.total}), 0)::text` })
      .from(O)
      .where(and(inArray(O.customerId, ids), sql`${O.status} <> 'cancelled'`))
      .groupBy(O.customerId),
  ]);
  return {
    rows: rows.map((r) => ({
      ...r,
      sessions: sessions.filter((s) => s.customerId === r.id),
      orders: orders.find((o) => o.customerId === r.id)?.n ?? 0,
      spent: orders.find((o) => o.customerId === r.id)?.total ?? "0",
    })),
    total: n,
  };
}

export type CustomerRow = Awaited<ReturnType<typeof listCustomers>>["rows"][number];

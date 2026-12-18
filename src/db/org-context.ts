import { AsyncLocalStorage } from "node:async_hooks";
import { SESSION_COOKIE, verifySession } from "@/lib/auth/token";

/**
 * Which organisation (tenant) the current work is for. In order:
 *  1. runAsOrg(id, fn): workers, jobs, scripts, sign-in and the platform console say it explicitly;
 *  2. the signed-in user's session cookie (its `org` claim, signed by us);
 *  3. FALLBACK_ORG_ID, for scripts and tests only. Never set on a server: a request with no session sees nothing
 *     (fail closed).
 */
// one for the whole process, like the pool (db/index.ts): `next dev` loads this file more than once, and a pool that
// asked another copy would not know the organisation runAsOrg() set
const shared = globalThis as unknown as { zxOrgScope?: AsyncLocalStorage<{ orgId: number }> };
const als = (shared.zxOrgScope ??= new AsyncLocalStorage<{ orgId: number }>());

export function runAsOrg<T>(orgId: number, fn: () => PromiseLike<T>): Promise<T> {
  if (!Number.isInteger(orgId) || orgId < 1) return Promise.reject(new Error(`Bad organisation id: ${orgId}`));
  // awaited inside: a drizzle query only runs when awaited, and must run in this organisation, not the caller's
  return als.run({ orgId }, async () => await fn());
}

/** The organisation set by runAsOrg(), if any (no session or fallback). */
export function explicitOrgId(): number | null {
  return als.getStore()?.orgId ?? null;
}

export function fallbackOrgId(): number | null {
  const v = Number(process.env.FALLBACK_ORG_ID);
  return Number.isInteger(v) && v > 0 ? v : null;
}

interface SessionScope {
  org: number | null;
  /** A read-only support visit from the platform console: the database refuses every write of the request. */
  readOnly: boolean;
}

// a signed cookie always says the same thing: remember the last few instead of checking the signature per query
const fromToken = new Map<string, SessionScope>();

async function sessionScope(): Promise<SessionScope | null> {
  let token: string | undefined;
  try {
    const { cookies } = await import("next/headers");
    token = (await cookies()).get(SESSION_COOKIE)?.value;
  } catch (e) {
    // Next's own signals (a page being made dynamic) must reach Next; "outside a request" just means no session
    if (e && typeof e === "object" && "digest" in e) throw e;
    return null;
  }
  if (!token) return null;
  const known = fromToken.get(token);
  if (known) return known;
  const user = await verifySession(token);
  const scope: SessionScope = { org: user?.org ?? null, readOnly: !!user?.support?.readOnly };
  if (fromToken.size > 500) fromToken.clear();
  fromToken.set(token, scope);
  return scope;
}

/** The organisation for the next query, or null (no rows visible, inserts refused). */
export async function resolveOrgId(): Promise<number | null> {
  return (await resolveScope()).org;
}

/** The organisation, and whether the work may write: runAsOrg() always may, a read-only support visit never. */
export async function resolveScope(): Promise<SessionScope> {
  const explicit = explicitOrgId();
  if (explicit) return { org: explicit, readOnly: false };
  const s = await sessionScope();
  return { org: s?.org ?? fallbackOrgId(), readOnly: s?.readOnly ?? false };
}

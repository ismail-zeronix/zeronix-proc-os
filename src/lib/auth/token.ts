import { jwtVerify, SignJWT } from "jose";
import { isRoleKey, type RoleKey } from "@/modules/role-keys";

export const SESSION_COOKIE = "zp_session";
export const SESSION_DAYS = 7;

export interface SessionUser {
  id: number;
  name: string;
  email: string;
  /** As it was when the cookie was signed; loadAccess() reads the one that counts. */
  role: RoleKey;
  /**
   * The user's session version when the cookie was signed. Changing the password, deactivating the user or "Sign out
   * everywhere" raises users.session_version, and every older cookie stops working at once (loadAccess compares them).
   * Cookies from before this existed count as version 1, the default, so nobody is signed out by the upgrade itself.
   */
  sv: number;
  /**
   * The organisation (tenant) the user works in; every query of their requests is scoped to it (db/org-context.ts).
   * Null on cookies from before organisations were in the cookie (a single-company install then uses organisation 1).
   */
  org: number | null;
  /**
   * A platform admin looking at this organisation through one of its admins (the platform console's "Enter"). Read only
   * unless they switched changes on, with a reason; lasts an hour and only while their platform sign-in is valid.
   */
  support?: { adminId: number; readOnly: boolean } | null;
}

/** How long a support visit's cookie lasts. */
export const SUPPORT_MINUTES = 60;

function key() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 16) throw new Error("AUTH_SECRET is missing or too short");
  return new TextEncoder().encode(s);
}

export async function signSession(user: SessionUser): Promise<string> {
  const support = user.support ? { sup: user.support.adminId, ro: user.support.readOnly } : {};
  return new SignJWT({ name: user.name, email: user.email, role: user.role, sv: user.sv, org: user.org, ...support })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(user.id))
    .setIssuedAt()
    .setExpirationTime(user.support ? `${SUPPORT_MINUTES}m` : `${SESSION_DAYS}d`)
    .sign(key());
}

export async function verifySession(token: string | undefined): Promise<SessionUser | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key());
    return {
      id: Number(payload.sub),
      name: String(payload.name),
      email: String(payload.email),
      role: isRoleKey(String(payload.role)) ? (payload.role as RoleKey) : "sales",
      sv: typeof payload.sv === "number" && Number.isInteger(payload.sv) ? payload.sv : 1,
      org: typeof payload.org === "number" && Number.isInteger(payload.org) && payload.org > 0 ? payload.org : null,
      support: typeof payload.sup === "number" ? { adminId: payload.sup, readOnly: payload.ro !== false } : null,
    };
  } catch {
    return null;
  }
}

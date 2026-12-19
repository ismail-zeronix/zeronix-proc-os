import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db, runAsOrg, schema as tenantSchema } from "@/db";
import { setSessionCookie } from "@/lib/auth/session-cookie";
import type { PlatformSession } from "@/lib/auth/platform-token";
import { addDays, billingState, extendPaidUntil, shouldPause, TRIAL_DAYS, type Plan } from "@/lib/billing";
import { dubaiToday } from "@/lib/dates";
import { addProjectTypes } from "@/lib/industry-apply";
import { createInvite, emailInvite } from "@/lib/invites";
import { countryPack, regionOf, type CountryCode } from "@/lib/countries";
import { regimeFor } from "@/lib/tax/regime";
import { UserError } from "@/lib/user-error";
import { DEFAULT_PACKAGE } from "@/modules/packages";
import { roleLabel, type RoleKey } from "@/modules/roles";
import { platformDb, schema } from "./db";
import { assertOffered } from "./countries";
import { cleanLimit, getPackage } from "./packages";
import { platformAudit } from "./session";

/** Every organisation with what the console lists: people, last sign-in, documents, file storage. */
export async function listTenants(only?: number) {
  const r = await platformDb.execute<{
    id: number;
    name: string;
    status: string;
    created_at: Date;
    package: string;
    user_limit: number | null;
    plan: Plan;
    trial_ends_on: string | null;
    paid_until: string | null;
    paused_reason: string;
    users: number;
    last_login: Date | null;
    quotes: number;
    invoices: number;
    storage: number;
    /** Checks of the nightly look at its books that do not agree (lib/books-check.ts); null before the first night. */
    books_off: number | null;
    books_since: string | null;
  }>(sql`
    SELECT o.id, o.name, o.status, o.created_at, coalesce(p.name, a.package, '') AS package, a.user_limit, o.plan, o.trial_ends_on::text, o.paid_until::text, o.paused_reason,
      (SELECT count(*)::int FROM users u WHERE u.organization_id = o.id AND u.is_active) AS users,
      (SELECT max(a.at) FROM audit_log a WHERE a.organization_id = o.id AND a.action IN ('auth.login', 'user.join')) AS last_login,
      (SELECT count(*)::int FROM quotes q WHERE q.organization_id = o.id) AS quotes,
      (SELECT count(*)::int FROM invoices i WHERE i.organization_id = o.id) AS invoices,
      (SELECT coalesce(sum(f.size), 0)::float FROM files f WHERE f.organization_id = o.id) AS storage,
      b.off AS books_off, b.off_since::text AS books_since
    FROM organizations o LEFT JOIN books_checks b ON b.organization_id = o.id LEFT JOIN org_access a ON a.organization_id = o.id LEFT JOIN platform_packages p ON p.key = a.package
    ${only ? sql`WHERE o.id = ${only}` : sql``}
    ORDER BY o.id`);
  return r.rows;
}

export async function getTenant(id: number) {
  const [org] = await platformDb.select().from(schema.organizations).where(eq(schema.organizations.id, id));
  if (!org) return null;
  const [people, visits, invites, [books]] = await Promise.all([
    platformDb
      .select({ id: schema.users.id, name: schema.users.name, email: schema.users.email, role: schema.users.role, ownRole: schema.roles.name, isActive: schema.users.isActive, createdAt: schema.users.createdAt })
      .from(schema.users)
      .leftJoin(schema.roles, eq(schema.roles.id, schema.users.roleId))
      .where(eq(schema.users.organizationId, id))
      .orderBy(schema.users.id),
    platformDb.select().from(schema.platformAuditLog).where(eq(schema.platformAuditLog.organizationId, id)).orderBy(sql`${schema.platformAuditLog.at} DESC`).limit(30),
    platformDb
      .select({ email: schema.invites.email, role: schema.invites.role, expiresAt: schema.invites.expiresAt, usedAt: schema.invites.usedAt, createdAt: schema.invites.createdAt, expired: sql<boolean>`${schema.invites.expiresAt} < now()` })
      .from(schema.invites)
      .where(eq(schema.invites.organizationId, id))
      .orderBy(sql`${schema.invites.createdAt} DESC`)
      .limit(10),
    platformDb.select().from(schema.booksChecks).where(eq(schema.booksChecks.organizationId, id)),
  ]);
  return { org, people, visits, invites, books: books ?? null };
}

/** What the console's health box shows: errors of the last day, background downloads waiting, organisations. */
export async function platformHealth() {
  const r = await platformDb.execute<{ errors: number; exports_waiting: number; exports_failed: number; orgs: number; paused: number }>(sql`
    SELECT
      (SELECT count(*)::int FROM error_log WHERE at > now() - interval '1 day') AS errors,
      (SELECT count(*)::int FROM export_jobs WHERE status IN ('queued', 'running')) AS exports_waiting,
      (SELECT count(*)::int FROM export_jobs WHERE status = 'failed' AND created_at > now() - interval '1 day') AS exports_failed,
      (SELECT count(*)::int FROM organizations) AS orgs,
      (SELECT count(*)::int FROM organizations WHERE status <> 'active') AS paused`);
  return r.rows[0];
}

export interface NewTenant {
  name: string;
  legalName?: string;
  /** Decides the currency, the tax regime, the time zone and the regions. */
  country: CountryCode;
  trn?: string;
  /** Registered for VAT; left out, yes. The exact day can be set in its own settings (Tax). */
  vatRegistered?: boolean;
  /** Emirate or governorate (key or name); left out, the first of the country. */
  region?: string;
  /** The first person: the owner of the company. */
  adminName: string;
  adminEmail: string;
  /** platform_packages.key; without one, the usual package. */
  package?: string;
  /** Another limit of people than the package's. */
  userLimit?: number | null;
}

/**
 * A new organisation, ready to use: its row (through the platform role: no organisation may add another), what its
 * package gives it, its own name on papers, TRN, project types, and a one-time link for its owner.
 */
export async function createTenant(admin: PlatformSession, input: NewTenant): Promise<{ id: number; inviteUrl: string; expiresAt: Date; emailed: boolean }> {
  const name = input.name.trim();
  if (name.length < 2) throw new UserError("Enter the company name.");
  const pack = countryPack(input.country);
  await assertOffered(pack.code);
  const registered = input.vatRegistered ?? true;
  const trn = registered ? (input.trn ?? "").replace(/[\s-]/g, "").toUpperCase() : "";
  const badTrn = regimeFor(pack.tax).validateTaxId(trn);
  if (badTrn) throw new UserError(badTrn);
  const p = await getPackage(input.package ?? DEFAULT_PACKAGE);
  const userLimit = input.userLimit === undefined ? p.userLimit : cleanLimit(input.userLimit, "The number of people", 10_000);
  const [dupe] = await platformDb.select({ id: schema.organizations.id }).from(schema.organizations).where(sql`lower(${schema.organizations.name}) = lower(${name})`);
  if (dupe) throw new UserError(`An organisation called "${name}" already exists (#${dupe.id}).`);

  const [org] = await platformDb
    .insert(schema.organizations)
    .values({
      name,
      legalName: (input.legalName ?? "").trim(),
      country: pack.code,
      baseCurrency: pack.currency,
      taxRegime: pack.tax,
      timezone: pack.timezone,
      // registered from the first day the country had VAT: everything it enters here carries VAT
      vatFrom: registered ? pack.vatSince : null,
      emirate: (input.region && regionOf(pack, input.region)?.key) || pack.regions[0].key,
      // a free trial from today (lib/billing.ts); the console can change it
      plan: "trial",
      trialEndsOn: addDays(dubaiToday(), TRIAL_DAYS),
    })
    .returning({ id: schema.organizations.id });
  await platformDb.insert(schema.orgAccess).values({ organizationId: org.id, package: p.key, features: p.features, userLimit, storageMb: p.storageMb, emailsPerDay: p.emailsPerDay });

  // the rest is the organisation's own data: written as that organisation, under its row-level security
  await runAsOrg(org.id, async () => {
    await db.insert(tenantSchema.brandProfile).values({ company: name, tagline: "", address: "", website: "", mainPhone: "", disclaimer: "" });
    if (trn) await db.insert(tenantSchema.settings).values({ key: "quote_trn", value: trn });
    await db.transaction((tx) => addProjectTypes(tx, org.id, "general"));
  });
  const invite = await createInvite(org.id, { email: input.adminEmail, name: input.adminName, role: "owner", createdBy: null });
  const emailed = await emailInvite({ to: input.adminEmail.trim().toLowerCase(), name: input.adminName, orgName: name, url: invite.url, expiresAt: invite.expiresAt });
  await platformAudit({ admin, action: "tenant.create", orgId: org.id, summary: `${name} (${pack.name}, ${pack.currency}${registered ? "" : ", not registered for VAT"}) created with package ${p.name}; owner invited: ${input.adminEmail.trim().toLowerCase()}${emailed ? " (emailed)" : ""}` });
  return { id: org.id, inviteUrl: invite.url, expiresAt: invite.expiresAt, emailed };
}

export async function setTenantStatus(admin: PlatformSession, id: number, status: "active" | "suspended", reason: string) {
  if (reason.trim().length < 3) throw new UserError("Say why.");
  if (status === "active") {
    // reactivating an organisation that is still unpaid past its grace days: the billing job would pause it again
    const [b] = await platformDb.select({ plan: schema.organizations.plan, trialEndsOn: schema.organizations.trialEndsOn, paidUntil: schema.organizations.paidUntil }).from(schema.organizations).where(eq(schema.organizations.id, id));
    if (b && shouldPause(billingState(b, dubaiToday()))) throw new UserError("It is still unpaid past its grace days, so it would be paused again within the hour. Record a payment or set a later date in Billing first.");
  }
  const [o] = await platformDb
    .update(schema.organizations)
    .set({ status, pausedReason: "", updatedAt: new Date() })
    .where(eq(schema.organizations.id, id))
    .returning({ name: schema.organizations.name });
  if (!o) throw new UserError("That organisation does not exist.");
  await platformAudit({ admin, action: status === "active" ? "tenant.reactivate" : "tenant.suspend", orgId: id, summary: `${o.name} ${status === "active" ? "reactivated" : "paused"}`, reason });
}

export interface BillingInput {
  plan: Plan;
  trialEndsOn: string | null;
  paidUntil: string | null;
  priceMonthly: number | null;
  note: string;
}

const isDay = (d: string | null) => d === null || (/^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().startsWith(d));

/** The organisation's plan and dates as typed in the console (lib/billing.ts). A new date starts the reminders again. */
export async function setTenantBilling(admin: PlatformSession, id: number, input: BillingInput) {
  if (!["trial", "paid", "free"].includes(input.plan)) throw new UserError("Pick a plan.");
  if (!isDay(input.trialEndsOn) || !isDay(input.paidUntil)) throw new UserError("Use real dates.");
  if (input.plan === "paid" && !input.paidUntil) throw new UserError("A paid plan needs its paid-until date.");
  if (input.priceMonthly != null && (!(input.priceMonthly >= 0) || input.priceMonthly > 1_000_000)) throw new UserError("Check the monthly price.");
  const [o] = await platformDb
    .update(schema.organizations)
    .set({
      plan: input.plan,
      trialEndsOn: input.trialEndsOn,
      paidUntil: input.paidUntil,
      priceMonthly: input.priceMonthly == null ? null : Math.round(input.priceMonthly * 100) / 100,
      billingNote: input.note.trim().slice(0, 500),
      billingReminder: "",
      updatedAt: new Date(),
    })
    .where(eq(schema.organizations.id, id))
    .returning({ name: schema.organizations.name });
  if (!o) throw new UserError("That organisation does not exist.");
  const st = billingState(input, dubaiToday());
  await platformAudit({ admin, action: "tenant.billing", orgId: id, summary: `${o.name}: ${input.plan}, ${st.label}${input.priceMonthly != null ? `, USD ${input.priceMonthly}/month` : ""}` });
}

/**
 * A payment received for `months`: paid until moves on (lib/billing.ts extendPaidUntil), the plan becomes paid, and an
 * organisation paused for being unpaid is active again.
 */
export async function recordPayment(admin: PlatformSession, id: number, months: number, reference: string): Promise<{ paidUntil: string }> {
  if (![1, 3, 6, 12].includes(months)) throw new UserError("Pick 1, 3, 6 or 12 months.");
  const [b] = await platformDb
    .select({ name: schema.organizations.name, status: schema.organizations.status, pausedReason: schema.organizations.pausedReason, plan: schema.organizations.plan, trialEndsOn: schema.organizations.trialEndsOn, paidUntil: schema.organizations.paidUntil })
    .from(schema.organizations)
    .where(eq(schema.organizations.id, id));
  if (!b) throw new UserError("That organisation does not exist.");
  if (b.plan === "free") throw new UserError("This organisation is on the free plan. Change its plan first.");
  const paidUntil = extendPaidUntil(b, dubaiToday(), months);
  const reactivate = b.status === "suspended" && b.pausedReason === "unpaid";
  await platformDb
    .update(schema.organizations)
    .set({ plan: "paid", paidUntil, billingReminder: "", ...(reactivate ? { status: "active" as const, pausedReason: "" } : {}), updatedAt: new Date() })
    .where(eq(schema.organizations.id, id));
  await platformAudit({
    admin,
    action: "tenant.payment",
    orgId: id,
    summary: `${b.name}: payment for ${months} month${months === 1 ? "" : "s"}, paid until ${paidUntil}${reactivate ? "; reactivated" : ""}`,
    reason: reference.trim().slice(0, 200),
  });
  return { paidUntil };
}

export async function newInvite(admin: PlatformSession, id: number, input: { email: string; name: string; role: RoleKey }) {
  if (input.role === "owner") {
    const [has] = await platformDb.select({ id: schema.users.id }).from(schema.users).where(and(eq(schema.users.organizationId, id), eq(schema.users.role, "owner"), eq(schema.users.isActive, true))).limit(1);
    if (has) throw new UserError("This company has an owner already. The owner can hand over in Settings › Plan and data.");
  }
  const invite = await createInvite(id, { ...input, createdBy: null });
  const [org] = await platformDb.select({ name: schema.organizations.name }).from(schema.organizations).where(eq(schema.organizations.id, id));
  const emailed = await emailInvite({ to: input.email.trim().toLowerCase(), name: input.name, orgName: org?.name ?? "your company", url: invite.url, expiresAt: invite.expiresAt });
  await platformAudit({ admin, action: "invite.create", orgId: id, summary: `Invitation for ${input.email.trim().toLowerCase()} (${roleLabel(input.role)})${emailed ? " (emailed)" : ""}` });
  return { ...invite, emailed };
}

/**
 * A support visit: this browser is signed in to the organisation as its owner (without one, its first admin), read only unless changes
 * are switched on (with a reason). Lasts an hour, ends with the platform sign-in, shows a red banner on every page, and
 * the owner sees it in Settings › Plan and data. Every visit is recorded.
 */
export async function enterTenant(admin: PlatformSession, id: number, opts: { readOnly: boolean; reason: string }) {
  const reason = opts.reason.trim();
  if (!opts.readOnly && reason.length < 5) throw new UserError("Say why changes are needed (at least a few words). It is recorded and shown to the company.");
  const [org] = await platformDb.select({ name: schema.organizations.name, status: schema.organizations.status }).from(schema.organizations).where(eq(schema.organizations.id, id));
  if (!org) throw new UserError("That organisation does not exist.");
  if (org.status !== "active") throw new UserError("This organisation is paused. Reactivate it first.");
  const [as] = await platformDb
    .select({ id: schema.users.id, name: schema.users.name, email: schema.users.email, role: schema.users.role, sv: schema.users.sessionVersion })
    .from(schema.users)
    .where(sql`${schema.users.organizationId} = ${id} AND ${schema.users.role} IN ('owner', 'admin') AND ${schema.users.isActive}`)
    .orderBy(sql`${schema.users.role} <> 'owner'`, schema.users.id)
    .limit(1);
  if (!as) throw new UserError("This organisation has no active owner or admin yet (the invitation may not be used). Nothing to look at.");
  await platformAudit({
    admin,
    action: opts.readOnly ? "support.enter" : "support.changes",
    orgId: id,
    summary: `${admin.name} opened ${org.name} ${opts.readOnly ? "read only" : "with changes on"} (as ${as.email})`,
    reason,
  });
  await setSessionCookie({ id: as.id, name: as.name, email: as.email, role: as.role, sv: as.sv, org: id, support: { adminId: admin.id, readOnly: opts.readOnly } });
}

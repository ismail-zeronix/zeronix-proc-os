import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { adminQuery, closeAdmin } from "./helpers/orgs";

// two cookies by name (the organisation's sign-in and the platform console's), set and read like a browser would
const jar = new Map<string, string>();
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (n: string) => (jar.has(n) ? { value: jar.get(n)! } : undefined),
    set: (n: string, v: string) => void jar.set(n, v),
    delete: (n: string) => void jar.delete(n),
  }),
  headers: async () => new Headers({ host: "demo.test" }),
}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw Object.assign(new Error(`redirect:${to}`), { digest: `NEXT_REDIRECT;${to}` });
  },
  notFound: () => {
    throw new Error("notFound");
  },
}));

const live = !!process.env.DATABASE_URL && !!process.env.AUTH_SECRET && !!process.env.TEST_ADMIN_DATABASE_URL;

describe.skipIf(!live)("the platform console (needs the test database)", () => {
  let db: typeof import("@/db").db;
  let schema: typeof import("@/db").schema;
  let pool: typeof import("@/db").pool;
  let sql: typeof import("drizzle-orm").sql;
  const tag = `ZZPLAT${Date.now()}`;
  const email = `${tag.toLowerCase()}@platform.test`;
  const password = "a-long-platform-password";
  let secret = "";
  let adminId = 0;
  let orgId = 0;
  let inviteToken = "";

  const codeNow = async (offset = 0) => {
    const { totpCode, totpStep } = await import("@/lib/totp");
    return totpCode(secret, totpStep() + offset);
  };
  const form = (o: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(o)) f.set(k, v);
    return f;
  };
  const platformLogin = async (code: string) => {
    const { platformLogin: login } = await import("@/app/(platform)/platform/login/actions");
    return login(undefined, form({ email, password, code })).catch((e: Error) => (e.message.startsWith("redirect:") ? { redirected: e.message } : Promise.reject(e)));
  };

  beforeAll(async () => {
    ({ db, schema, pool } = await import("@/db"));
    ({ sql } = await import("drizzle-orm"));
    const { newTotpSecret } = await import("@/lib/totp");
    const { encryptSecret } = await import("@/lib/crypto");
    const bcrypt = (await import("bcryptjs")).default;
    secret = newTotpSecret();
    [{ id: adminId }] = await adminQuery<{ id: number }>("INSERT INTO platform_admins (name, email, password_hash, totp_secret) VALUES ($1, $2, $3, $4) RETURNING id", [
      `${tag} Admin`,
      email,
      await bcrypt.hash(password, 10),
      encryptSecret(secret),
    ]);
  });

  afterAll(async () => {
    const { closeBus } = await import("@/lib/chat/bus");
    await closeBus();
    await pool.end();
    await closeAdmin();
  });

  it("signs in only with the password and a fresh authenticator code, each code once", async () => {
    jar.clear();
    expect(await platformLogin("000000")).toEqual({ error: "Wrong email, password or code." });
    const code = await codeNow();
    expect(await platformLogin(code)).toEqual({ redirected: "redirect:/platform" });
    expect(jar.has("zp_platform")).toBe(true);
    // the same code again (a replay) is refused
    jar.delete("zp_platform");
    expect(await platformLogin(code)).toMatchObject({ error: expect.any(String) });
    expect(jar.has("zp_platform")).toBe(false);
    // next time step: fine again
    expect(await platformLogin(await codeNow(1))).toEqual({ redirected: "redirect:/platform" });
  });

  it("with PLATFORM_LOGIN_CODE=off the password alone signs in, and a wrong one is still refused", async () => {
    process.env.PLATFORM_LOGIN_CODE = "off";
    try {
      jar.clear();
      const { platformLogin: login } = await import("@/app/(platform)/platform/login/actions");
      const go = (pw: string) => login(undefined, form({ email, password: pw })).catch((e: Error) => (e.message.startsWith("redirect:") ? { redirected: e.message } : Promise.reject(e)));
      expect(await go("not-the-password")).toEqual({ error: "Wrong email or password." });
      expect(await go(password)).toEqual({ redirected: "redirect:/platform" });
      expect(jar.has("zp_platform")).toBe(true);
    } finally {
      delete process.env.PLATFORM_LOGIN_CODE;
    }
  });

  it("a tenant cookie can never pass as a platform cookie", async () => {
    const { signSession } = await import("@/lib/auth/token");
    const { verifyPlatform } = await import("@/lib/auth/platform-token");
    const tenant = await signSession({ id: adminId, name: "x", email, role: "admin", sv: 1, org: 1 });
    expect(await verifyPlatform(tenant)).toBeNull();
    const { loadPlatformAdmin } = await import("@/platform/session");
    expect((await loadPlatformAdmin())?.id).toBe(adminId);
  });

  it("makes an Omani company in rials, with Oman VAT, and refuses a UAE tax number for it", async () => {
    const { createTenantAction } = await import("@/app/(platform)/platform/actions");
    expect(await createTenantAction({ country: "OM", name: `${tag} Muscat Co`, trn: "100000000000077", adminName: "Salim", adminEmail: `${tag.toLowerCase()}-om0@example.test` })).toMatchObject({ ok: false, error: expect.stringMatching(/VATIN/) });
    const r = await createTenantAction({ country: "OM", name: `${tag} Muscat Co`, trn: "OM1100012345", region: "Dhofar", adminName: "Salim", adminEmail: `${tag.toLowerCase()}-om@example.test` });
    if (!r.ok) throw new Error(r.error);
    const [o] = await adminQuery<{ country: string; base_currency: string; tax_regime: string; timezone: string; emirate: string }>("SELECT country, base_currency, tax_regime, timezone, emirate FROM organizations WHERE id = $1", [r.id]);
    expect(o).toEqual({ country: "OM", base_currency: "OMR", tax_regime: "OM_VAT", timezone: "Asia/Muscat", emirate: "dhofar" });
    await adminQuery("DELETE FROM invites WHERE organization_id = $1", [r.id]).catch(() => {});
  });

  it("creates an organisation that is ready to use, with its package, and its owner joins by link", async () => {
    const { createTenantAction } = await import("@/app/(platform)/platform/actions");
    const r = await createTenantAction({ country: "AE", name: `${tag} Trading LLC`, trn: "100000000000077", adminName: "Fatima", adminEmail: `${tag.toLowerCase()}-first@example.test` });
    if (!r.ok) throw new Error(r.error);
    orgId = r.id;
    expect(r.inviteUrl).toMatch(/^http:\/\/demo\.test\/invite\/[A-Za-z0-9_-]{40,}$/);
    inviteToken = r.inviteUrl.split("/invite/")[1];
    const [org] = await adminQuery<{ status: string }>("SELECT status FROM organizations WHERE id = $1", [orgId]);
    expect(org.status).toBe("active");
    const { FIRST_PACKAGES, DEFAULT_PACKAGE } = await import("@/modules/packages");
    const [access] = await adminQuery<{ package: string; features: string[]; user_limit: number | null }>("SELECT package, features, user_limit FROM org_access WHERE organization_id = $1", [orgId]);
    const trade = FIRST_PACKAGES.find((p) => p.key === DEFAULT_PACKAGE)!;
    expect(access).toEqual({ package: DEFAULT_PACKAGE, features: [...trade.features], user_limit: trade.userLimit });
    const [brand] = await adminQuery<{ company: string }>("SELECT company FROM brand_profile WHERE organization_id = $1", [orgId]);
    expect(brand.company).toBe(`${tag} Trading LLC`);
    const [types] = await adminQuery<{ n: number }>("SELECT count(*)::int AS n FROM project_types WHERE organization_id = $1", [orgId]);
    expect(types.n).toBe(4); // the general set (lib/project-templates.ts)
    const [tasks] = await adminQuery<{ n: number }>("SELECT count(*)::int AS n FROM project_task_templates WHERE organization_id = $1", [orgId]);
    expect(tasks.n).toBeGreaterThan(20);
    const [cur] = await adminQuery<{ country: string; base_currency: string; tax_regime: string; timezone: string; emirate: string }>("SELECT country, base_currency, tax_regime, timezone, emirate FROM organizations WHERE id = $1", [orgId]);
    expect(cur).toEqual({ country: "AE", base_currency: "AED", tax_regime: "AE_VAT", timezone: "Asia/Dubai", emirate: "abu_dhabi" });
    // the same name twice is refused
    const again = await createTenantAction({ country: "AE", name: `${tag} Trading LLC`, adminName: "X", adminEmail: `${tag.toLowerCase()}-x@example.test` });
    expect(again).toMatchObject({ ok: false });

    const { lookupInvite, acceptInvite } = await import("@/lib/invites");
    expect(await lookupInvite(inviteToken)).toMatchObject({ orgId, orgName: `${tag} Trading LLC`, role: "owner", problem: null });
    const u = await acceptInvite(inviteToken, { name: "Fatima", password: "fatima-password" });
    expect(u).toMatchObject({ orgId, role: "owner" });
    expect((await lookupInvite(inviteToken))?.problem).toMatch(/already used/);
    await expect(acceptInvite(inviteToken, { name: "Again", password: "fatima-password" })).rejects.toThrow(/already used/);
    // a made-up token is nothing
    expect(await lookupInvite("x".repeat(43))).toBeNull();
  });

  it("keeps the user limit", async () => {
    const { setAccessAction } = await import("@/app/(platform)/platform/actions");
    expect(await setAccessAction(orgId, { userLimit: 1, reason: "test" })).toEqual({ ok: true });
    const { createInvite } = await import("@/lib/invites");
    await expect(createInvite(orgId, { email: `${tag.toLowerCase()}-2@example.test`, role: "sales", createdBy: null })).rejects.toThrow(/allows 1 person/);
    expect(await setAccessAction(orgId, { userLimit: null, reason: "" })).toMatchObject({ ok: false, error: expect.stringMatching(/Say why/) });
    await setAccessAction(orgId, { userLimit: null, reason: "test over" });
  });

  it("gives one company more or less than its package; the company cannot change that itself", async () => {
    const A = await import("@/app/(platform)/platform/actions");
    const { runAsOrg } = await import("@/db");
    const { companyFeatures, orgPlan } = await import("@/lib/access/plan");
    const working = async () => new Set((await runAsOrg(orgId, () => companyFeatures(orgId))).filter((f) => f.on).map((f) => f.key));
    expect((await working()).has("crm")).toBe(false);
    // a trial of CRM until a day, and delivery notes taken away
    expect(await A.setAccessAction(orgId, { exceptions: { crm: { to: "on", until: "2099-12-31" }, delivery: { to: "off" } }, reason: "trial" })).toEqual({ ok: true });
    const on = await working();
    expect(on.has("crm")).toBe(true);
    expect(on.has("delivery")).toBe(false);
    expect((await runAsOrg(orgId, () => companyFeatures(orgId))).find((f) => f.key === "crm")).toMatchObject({ why: "trial", until: "2099-12-31" });
    // a trial that ended counts no more
    await A.setAccessAction(orgId, { exceptions: { crm: { to: "on", until: "2000-01-01" } }, reason: "trial over" });
    expect((await working()).has("crm")).toBe(false);
    // a fixed setting: the company reads the platform's value and cannot save its own
    expect(await A.setAccessAction(orgId, { locks: { quote_valid_days: { value: "21" }, quote_margin_pct: { hidden: true } }, reason: "house rule" })).toEqual({ ok: true });
    const { getSettings } = await import("@/lib/settings");
    expect((await runAsOrg(orgId, () => getSettings())).quote_valid_days).toBe("21");
    expect((await runAsOrg(orgId, () => orgPlan(orgId))).locks.quote_margin_pct).toEqual({ hidden: true });
    // the app's own database role may read what it was given, never write it
    await expect(runAsOrg(orgId, () => db.update(schema.orgAccess).set({ features: ["crm"] }))).rejects.toThrow();
    await expect(runAsOrg(orgId, () => db.insert(schema.platformPackages).values({ key: "free_for_me", name: "Mine" }))).rejects.toThrow();
    // a bad value is refused, and the history says what changed and why
    expect(await A.setAccessAction(orgId, { locks: { quote_valid_days: { value: "nine" } }, reason: "x y z" })).toMatchObject({ ok: false });
    const [said] = await adminQuery<{ summary: string; reason: string }>("SELECT summary, reason FROM platform_audit_log WHERE organization_id = $1 AND action = 'access.change' ORDER BY id DESC LIMIT 1", [orgId]);
    expect(said).toMatchObject({ reason: "house rule", summary: expect.stringMatching(/fixed to 21/) });
    await A.setAccessAction(orgId, { exceptions: {}, locks: {}, reason: "back to the package" });
  });

  it("packages: made, changed for the companies that have them or only for new ones, removed when unused", async () => {
    const A = await import("@/app/(platform)/platform/actions");
    const made = await A.savePackageAction({ key: "", name: `${tag} Pack`, hint: "", price: 12.5, features: ["serials"], userLimit: 2, storageMb: null, emailsPerDay: null, isActive: true, forAll: true });
    // serial numbers need stock
    expect(made).toMatchObject({ ok: false, error: expect.stringMatching(/needs Stock/) });
    const ok = await A.savePackageAction({ key: "", name: `${tag} Pack`, hint: "", price: 12.5, features: ["stock", "serials"], userLimit: 2, storageMb: null, emailsPerDay: null, isActive: true, forAll: true });
    if (!ok.ok) throw new Error(ok.error);
    expect(await A.movePackageAction([orgId], ok.key, "test")).toEqual({ ok: true, moved: 1 });
    await A.savePackageAction({ key: ok.key, name: `${tag} Pack`, hint: "", price: 12.5, features: ["stock"], userLimit: 3, storageMb: null, emailsPerDay: null, isActive: true, forAll: false });
    const [kept] = await adminQuery<{ features: string[] }>("SELECT features FROM org_access WHERE organization_id = $1", [orgId]);
    expect(kept.features).toEqual(["stock", "serials"]);
    await A.savePackageAction({ key: ok.key, name: `${tag} Pack`, hint: "", price: 12.5, features: ["stock"], userLimit: 3, storageMb: null, emailsPerDay: null, isActive: true, forAll: true });
    const [now] = await adminQuery<{ features: string[]; user_limit: number }>("SELECT features, user_limit FROM org_access WHERE organization_id = $1", [orgId]);
    expect(now).toEqual({ features: ["stock"], user_limit: 3 });
    expect(await A.deletePackageAction(ok.key)).toMatchObject({ ok: false, error: expect.stringMatching(/still have/) });
    await A.movePackageAction([orgId], "trade", "back");
    expect(await A.deletePackageAction(ok.key)).toEqual({ ok: true });
  });

  it("starts a 30-day trial; a recorded payment moves paid-until on and reactivates a company paused for being unpaid", async () => {
    const { setBillingAction, recordPaymentAction, setStatusAction } = await import("@/app/(platform)/platform/actions");
    const { dubaiToday } = await import("@/lib/dates");
    const { addDays, addMonths } = await import("@/lib/billing");
    const today = dubaiToday();
    const row = async () =>
      (await adminQuery<{ plan: string; trial_ends_on: string | null; paid_until: string | null; status: string; paused_reason: string }>(
        "SELECT plan, trial_ends_on::text, paid_until::text, status, paused_reason FROM organizations WHERE id = $1",
        [orgId],
      ))[0];
    expect(await row()).toMatchObject({ plan: "trial", trial_ends_on: addDays(today, 30), paid_until: null });
    expect(await setBillingAction(orgId, { plan: "paid", trialEndsOn: null, paidUntil: null, priceMonthly: null, note: "" })).toMatchObject({ ok: false });
    // unpaid for weeks, so the billing job paused it
    expect(await setBillingAction(orgId, { plan: "paid", trialEndsOn: null, paidUntil: addDays(today, -20), priceMonthly: 99, note: "pays by transfer" })).toEqual({ ok: true });
    await adminQuery("UPDATE organizations SET status = 'suspended', paused_reason = 'unpaid' WHERE id = $1", [orgId]);
    // reactivating it without a payment would only be undone within the hour
    expect(await setStatusAction(orgId, "active", "trying")).toMatchObject({ ok: false, error: expect.stringMatching(/still unpaid/) });
    expect(await recordPaymentAction(orgId, 2, "x")).toMatchObject({ ok: false });
    expect(await recordPaymentAction(orgId, 1, "INV-TEST-1")).toEqual({ ok: true, paidUntil: addMonths(today, 1) });
    expect(await row()).toEqual({ plan: "paid", trial_ends_on: null, paid_until: addMonths(today, 1), status: "active", paused_reason: "" });
    const [audit] = await adminQuery<{ summary: string; reason: string }>("SELECT summary, reason FROM platform_audit_log WHERE organization_id = $1 AND action = 'tenant.payment'", [orgId]);
    expect(audit).toMatchObject({ reason: "INV-TEST-1", summary: expect.stringMatching(/reactivated/) });
    // back to an open trial for the tests below
    expect(await setBillingAction(orgId, { plan: "trial", trialEndsOn: null, paidUntil: null, priceMonthly: null, note: "" })).toEqual({ ok: true });
  });

  it("turns a trial request into a company, or declines it", async () => {
    const { submitTrialRequest } = await import("@/lib/trial-requests");
    const { createTenantAction, declineTrialAction } = await import("@/app/(platform)/platform/actions");
    const reqEmail = `${tag.toLowerCase()}-req@example.test`;
    const a = await submitTrialRequest({ company: `${tag} Request Co`, contactName: "Sara Ali", email: reqEmail, phone: "", teamSize: "6-20", message: "" }, "10.1.1.1");
    expect(a.isNew).toBe(true);
    const r = await createTenantAction({ country: "AE", name: `${tag} Request Co`, adminName: "Sara Ali", adminEmail: reqEmail, requestId: a.id });
    if (!r.ok) throw new Error(r.error);
    expect(await adminQuery("SELECT status, org_id, decided_by FROM trial_requests WHERE id = $1", [a.id])).toEqual([{ status: "approved", org_id: r.id, decided_by: adminId }]);
    const b = await submitTrialRequest({ company: `${tag} Spam Co`, contactName: "X Y", email: `${tag.toLowerCase()}-spam@example.test`, phone: "", teamSize: "", message: "" }, "10.1.1.1");
    expect(await declineTrialAction(b.id, "not a real company")).toEqual({ ok: true });
    expect(await adminQuery("SELECT status, decline_reason FROM trial_requests WHERE id = $1", [b.id])).toEqual([{ status: "declined", decline_reason: "not a real company" }]);
    expect(await declineTrialAction(b.id, "again")).toMatchObject({ ok: false });
  });

  it("enters read only: the banner's flag is set, and neither the app nor the database accepts a change", async () => {
    const { enterAction } = await import("@/app/(platform)/platform/actions");
    await expect(enterAction(orgId, true, "")).rejects.toThrow(/redirect:\//);
    const { loadAccess } = await import("@/lib/auth/session");
    const { assertCan } = await import("@/lib/access/guard");
    const access = await loadAccess();
    expect(access).toMatchObject({ orgId, role: { key: "owner" }, support: { adminId, readOnly: true } });
    await expect(assertCan("customers.make")).rejects.toThrow(/read-only support view/);
    // the database itself refuses: the connection is in read-only mode for this request
    await expect(db.insert(schema.contacts).values({ name: `${tag} sneaky`, nameNorm: "sneaky" })).rejects.toThrow();
    const n = await db.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM contacts`);
    expect(n.rows[0].n).toBe(0);
    // without the platform sign-in the visit is over
    const platform = jar.get("zp_platform")!;
    jar.delete("zp_platform");
    expect(await loadAccess()).toBeNull();
    jar.set("zp_platform", platform);
  });

  it("changes need a reason, and then go through", async () => {
    const { enterAction } = await import("@/app/(platform)/platform/actions");
    expect(await enterAction(orgId, false, "")).toMatchObject({ ok: false, error: expect.stringMatching(/Say why/) });
    await expect(enterAction(orgId, false, "ticket 12: fix the TRN")).rejects.toThrow(/redirect:\//);
    const { loadAccess } = await import("@/lib/auth/session");
    const { assertCan } = await import("@/lib/access/guard");
    expect((await loadAccess())?.support).toMatchObject({ readOnly: false });
    await expect(assertCan("customers.make")).resolves.toBeTruthy();
    await db.insert(schema.contacts).values({ name: `${tag} fixed`, nameNorm: `${tag.toLowerCase()} fixed` });
    // but never the person's own account
    const { signOutEverywhere } = await import("@/app/(app)/account/actions");
    await expect(signOutEverywhere()).rejects.toThrow(/support visit/);
  });

  it("the company sees every visit and cannot change or remove the record", async () => {
    const rows = await db.select().from(schema.platformAuditLog);
    expect(rows.every((r) => r.organizationId === orgId)).toBe(true);
    expect(rows.map((r) => r.action)).toEqual(expect.arrayContaining(["tenant.create", "support.enter", "support.changes"]));
    expect(rows.find((r) => r.action === "support.changes")?.reason).toBe("ticket 12: fix the TRN");
    await expect(db.execute(sql`DELETE FROM platform_audit_log`)).rejects.toThrow();
    await expect(db.execute(sql`UPDATE platform_audit_log SET reason = ''`)).rejects.toThrow();
    // and the app's role cannot read who the platform admins are
    await expect(db.execute(sql`SELECT * FROM platform_admins`)).rejects.toThrow();
  });

  it("pausing an organisation ends its sessions and stops its sign-in", async () => {
    const { setStatusAction } = await import("@/app/(platform)/platform/actions");
    expect(await setStatusAction(orgId, "suspended", "test")).toEqual({ ok: true });
    const { loadAccess } = await import("@/lib/auth/session");
    expect(await loadAccess()).toBeNull();
    const { loginUser } = await import("@/lib/auth/login-user");
    expect((await loginUser(`${tag.toLowerCase()}-first@example.test`))?.orgActive).toBe(false);
    await setStatusAction(orgId, "active", "test over");
  });

  it("closes an organisation: paused, scheduled, then deleted for good; the platform's record stays", async () => {
    const A = await import("@/app/(platform)/platform/actions");
    const name = `${tag} Closing Co`;
    const made = await A.createTenantAction({ country: "AE", name, adminName: "Zaid", adminEmail: `${tag.toLowerCase()}-close@example.test` });
    if (!made.ok) throw new Error(made.error);
    const cid = made.id;
    // someone joined and worked in it, so it cannot be deleted at once
    const { acceptInvite } = await import("@/lib/invites");
    await acceptInvite(made.inviteUrl.split("/invite/")[1], { name: "Zaid", password: "zaid-password" });
    await adminQuery("INSERT INTO contacts (organization_id, name, name_norm) VALUES ($1, 'Their customer', 'theircustomer')", [cid]);

    expect(await A.scheduleDeletionAction(cid, name, "leaving")).toMatchObject({ ok: false, error: expect.stringMatching(/Pause the company first/) });
    expect(await A.setStatusAction(cid, "suspended", "closing")).toEqual({ ok: true });
    expect(await A.scheduleDeletionAction(cid, "Some other company", "leaving")).toMatchObject({ ok: false, error: expect.stringMatching(/Type the company's name/) });
    expect(await A.scheduleDeletionAction(cid, name.toLowerCase(), "leaving")).toMatchObject({ ok: true });
    expect(await A.deleteTenantAction(cid, name)).toMatchObject({ ok: false, error: expect.stringMatching(/deletion date has not come/) });
    expect(await A.cancelDeletionAction(cid)).toEqual({ ok: true });
    expect(await A.scheduleDeletionAction(cid, name, "leaving after all")).toMatchObject({ ok: true });
    await adminQuery("UPDATE organizations SET delete_after = current_date - 1 WHERE id = $1", [cid]);
    await expect(A.deleteTenantAction(cid, name)).rejects.toThrow(/redirect:\/platform/);

    const [left] = await adminQuery<Record<string, number>>(
      `SELECT (SELECT count(*)::int FROM organizations WHERE id = $1) AS orgs, (SELECT count(*)::int FROM users WHERE organization_id = $1) AS users,
              (SELECT count(*)::int FROM contacts WHERE organization_id = $1) AS companies, (SELECT count(*)::int FROM brand_profile WHERE organization_id = $1) AS brand,
              (SELECT count(*)::int FROM invites WHERE organization_id = $1) AS invites`,
      [cid],
    );
    expect(left).toEqual({ orgs: 0, users: 0, companies: 0, brand: 0, invites: 0 });
    const trail = await adminQuery<{ action: string; organization_id: number | null }>("SELECT action, organization_id FROM platform_audit_log WHERE summary LIKE $1 ORDER BY id", [`${name}%`]);
    expect(trail.map((t) => t.action)).toEqual(expect.arrayContaining(["tenant.create", "tenant.close", "tenant.close_cancel", "tenant.delete"]));
    expect(trail.every((t) => t.organization_id === null)).toBe(true);
    // the other organisation is untouched, and the app's own role can never call the function
    expect(await adminQuery("SELECT count(*)::int AS n FROM organizations WHERE id = $1", [orgId])).toEqual([{ n: 1 }]);
    const err = (await db
      .execute(sql`SELECT platform_delete_org(${orgId})`)
      .then(() => null)
      .catch((e: unknown) => e)) as { code?: string; cause?: { code?: string } } | null;
    expect(err?.cause?.code ?? err?.code).toBe("42501");
  });

  it("the console refuses anyone without a platform sign-in", async () => {
    jar.clear();
    const { createTenantAction } = await import("@/app/(platform)/platform/actions");
    expect(await createTenantAction({ country: "AE", name: `${tag} nope`, adminName: "N", adminEmail: "n@example.test" })).toMatchObject({ ok: false, error: expect.stringMatching(/sign in/i) });
  });
});

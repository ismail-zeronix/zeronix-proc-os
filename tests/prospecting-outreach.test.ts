import { afterAll, describe, expect, it, vi } from "vitest";
import { addWorkingDays, enrollOutcome, firstName, greetingFor, offerLine, pickRecipients, render, schedule, shortCompany, unfilled, whyNot, type EligibilityInput, type RecipientPerson } from "@/lib/prospecting/outreach-rules";
import { DEFAULT_FIRST, FOLLOW_UPS } from "@/lib/prospecting/writer-rules";
import { guessIndustry } from "@/lib/prospecting/industry";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
const launchTestUser = vi.hoisted(() => ({ id: 0 }));
vi.mock("@/lib/prospecting/access", async (orig) => ({ ...(await orig<typeof import("@/lib/prospecting/access")>()), assertOutreachFull: async () => ({ id: launchTestUser.id }) }));

describe("merge fields", () => {
  it("fills known fields and reports the empty ones", () => {
    const r = render("Hi {first_name}, {personal_line} {company}", { first_name: "Sara", company: "Acme", personal_line: " " });
    expect(r.text).toBe("Hi Sara, {personal_line} Acme");
    expect(r.missing).toEqual(["personal_line"]);
    expect(unfilled(r.text)).toEqual(["personal_line"]);
  });

  it("writes names the way people do in an email", () => {
    expect(firstName("Mr. Ahmed Al Mansoori")).toBe("Ahmed");
    expect(firstName("Dr Sara Khan")).toBe("Sara");
    expect(shortCompany("Acme Trading FZ-LLC")).toBe("Acme Trading");
    expect(shortCompany("Blue Sky L.L.C.")).toBe("Blue Sky");
    expect(shortCompany("LLC")).toBe("LLC");
    expect(offerLine("New office IT setup: laptops.")).toBe("new office IT setup: laptops");
    expect(offerLine("CCTV and networking")).toBe("CCTV and networking");
  });
});

describe("who may be emailed", () => {
  const ok: EligibilityInput = {
    toEmail: "sara@acme.ae",
    companyStatus: "ready",
    suppressed: false,
    inCrm: "",
    openEnrollment: false,
    daysSinceLast: null,
  };

  it("allows a ready prospect with a confirmed email", () => {
    expect(whyNot(ok)).toBeNull();
  });

  it("blocks each unsafe case with a reason", () => {
    expect(whyNot({ ...ok, toEmail: "" })).toContain("no confirmed email");
    expect(whyNot({ ...ok, suppressed: true })).toContain("do-not-contact");
    expect(whyNot({ ...ok, inCrm: "Acme Trading LLC" })).toBe("already in the CRM (Acme Trading LLC)");
    expect(whyNot({ ...ok, companyStatus: "converted" })).toContain("converted");
    expect(whyNot({ ...ok, openEnrollment: true })).toContain("already in a campaign");
    expect(whyNot({ ...ok, daysSinceLast: 30 })).toContain("wait 90");
    expect(whyNot({ ...ok, daysSinceLast: 120 })).toBeNull();
  });
});

describe("recipients", () => {
  const p = (id: number, email: string, extra: Partial<RecipientPerson> = {}): RecipientPerson => ({ id, name: `P${id}`, email, emailStatus: "verified", isPrimary: false, roleKind: "influencer", ...extra });

  it("puts the main contact in To and every other confirmed address on Cc", () => {
    const r = pickRecipients("info@sajaya.ae", [p(1, "neliza@sajaya.ae"), p(2, "Salem@Sajaya.ae", { isPrimary: true, roleKind: "decision", name: "Salem Ali" }), p(3, "x@sajaya.ae", { emailStatus: "guess" })]);
    expect(r).toEqual({ to: "salem@sajaya.ae", personId: 2, personName: "Salem Ali", cc: ["neliza@sajaya.ae", "info@sajaya.ae"] });
  });

  it("writes to the company inbox when no owner or manager has an email, keeping staff on Cc", () => {
    expect(pickRecipients("info@sajaya.ae", [p(1, "agent@sajaya.ae")])).toEqual({ to: "info@sajaya.ae", personId: null, personName: "", cc: ["agent@sajaya.ae"] });
    expect(pickRecipients("", [p(1, "agent@sajaya.ae")])?.to).toBe("agent@sajaya.ae");
  });

  it("never uses guesses or blocked addresses, and keeps Cc short", () => {
    expect(pickRecipients("", [p(1, "a@x.ae", { emailStatus: "guess" })])).toBeNull();
    const many = pickRecipients("info@x.ae", [p(1, "a@x.ae", { isPrimary: true }), p(2, "b@x.ae"), p(3, "c@x.ae"), p(4, "d@x.ae"), p(5, "e@x.ae")], new Set(["b@x.ae"]));
    expect(many?.cc).toEqual(["c@x.ae", "d@x.ae", "e@x.ae"]);
    expect(pickRecipients("info@x.ae", [], new Set(["x.ae"]))).toBeNull();
  });

  it("greets a person by first name and an inbox as a team", () => {
    expect(greetingFor("Mr. Salem Ali", "Sajaya Real Estate LLC")).toBe("Hi Salem");
    expect(greetingFor("", "Sajaya Real Estate L.L.C")).toBe("Hello Sajaya Real Estate team");
  });
});

describe("enrollOutcome", () => {
  it("waits in Review when the campaign asks for review", () => {
    expect(enrollOutcome(true, null, new Date("2027-01-02T08:00:00Z"))).toEqual({ status: "draft", nextSendAt: null, approvedAt: null });
  });
  it("goes straight into the sending queue when review is off, due now", () => {
    const now = new Date("2027-01-02T08:00:00Z");
    expect(enrollOutcome(false, null, now)).toEqual({ status: "active", nextSendAt: now, approvedAt: now });
  });
  it("honours a future campaign start date instead of sending immediately", () => {
    const now = new Date("2027-01-02T08:00:00Z");
    const startAt = new Date("2027-01-05T05:00:00Z");
    expect(enrollOutcome(false, startAt, now)).toEqual({ status: "active", nextSendAt: startAt, approvedAt: now });
  });
  it("ignores a start date that has already passed", () => {
    const now = new Date("2027-01-02T08:00:00Z");
    const startAt = new Date("2026-12-01T00:00:00Z");
    expect(enrollOutcome(false, startAt, now)).toEqual({ status: "active", nextSendAt: now, approvedAt: now });
  });
});

describe("the default first-email template", () => {
  it("fills with only the fields every prospect has, even with no personal line, offer or signal", () => {
    const vars = { greeting: "Hi Sara", company: "Acme Trading", sender_first_name: "Sam" };
    const { missing } = render(DEFAULT_FIRST, vars);
    expect(missing).toEqual([]);
    expect(unfilled(render(DEFAULT_FIRST, vars).text)).toEqual([]);
  });

  it("the seeded follow-ups also fill with only fields every prospect has (no personal line, offer or signal)", () => {
    const vars = { greeting: "Hi Sara" };
    for (const f of FOLLOW_UPS) expect(render(f.body, vars).missing).toEqual([]);
  });
});

describe("industry", () => {
  it("guesses from the company name, real estate before finance", () => {
    expect(guessIndustry("S T CLAIR REAL ESTATES BROKER L.L.C")).toBe("Real estate");
    expect(guessIndustry("BUHALEEBA REAL ESTAE (L. L. C)")).toBe("Real estate");
    expect(guessIndustry("Al Noor Polyclinic")).toBe("Healthcare");
    expect(guessIndustry("AL GHURAIR CENTRE(L.L.C.)", "")).toBe("");
    expect(guessIndustry("ABC LLC", "General Trading")).toBe("Trading");
  });
});

describe("working days", () => {
  it("skips Saturday and Sunday", () => {
    // Friday 30 Oct 2026 + 3 working days = Wednesday 4 Nov
    expect(addWorkingDays("2026-10-30", 3)).toBe("2026-11-04");
    expect(addWorkingDays("2026-10-31", 1)).toBe("2026-11-02");
    expect(schedule("2026-11-02", [0, 3, 4, 7])).toEqual(["2026-11-02", "2026-11-05", "2026-11-11", "2026-11-20"]);
  });
});

describe("enroll", async () => {
  const { db, schema } = await import("@/db");
  const D = await import("drizzle-orm");
  const { enroll } = await import("@/lib/prospecting/outreach");
  const companyIds: number[] = [];
  const sequenceIds: number[] = [];
  const campaignIds: number[] = [];
  const userIds: number[] = [];

  const newUser = async (tag: string) => {
    const [u] = await db.insert(schema.users).values({ name: `Enroll test ${tag}`, email: `enroll-test-${tag}-${Date.now()}@example.test`, passwordHash: "x", role: "sales", apps: ["prospecting"] }).returning({ id: schema.users.id });
    userIds.push(u.id);
    return u.id;
  };

  const newCompany = async (tag: string) => {
    const [c] = await db
      .insert(schema.prospectCompanies)
      .values({ name: `Enroll Test ${tag}`, nameNorm: `enrolltest${tag}`, domain: `enroll-test-${tag}-${Date.now()}.example`, email: `info@enroll-test-${tag}-${Date.now()}.example`, status: "ready" })
      .returning({ id: schema.prospectCompanies.id });
    companyIds.push(c.id);
    return c.id;
  };

  const newCampaign = async (review: boolean) => {
    const [seq] = await db.insert(schema.outreachSequences).values({ name: `Enroll test sequence (review=${review})` }).returning({ id: schema.outreachSequences.id });
    sequenceIds.push(seq.id);
    await db.insert(schema.outreachSequenceSteps).values({ sequenceId: seq.id, position: 1, delayDays: 0, subject: "{company}: a quick question", body: DEFAULT_FIRST });
    const [c] = await db.insert(schema.outreachCampaigns).values({ name: `Enroll test campaign (review=${review})`, sequenceId: seq.id, review, status: "active" }).returning({ id: schema.outreachCampaigns.id });
    campaignIds.push(c.id);
    return c.id;
  };

  afterAll(async () => {
    if (campaignIds.length) await db.delete(schema.outreachCampaigns).where(D.inArray(schema.outreachCampaigns.id, campaignIds));
    if (sequenceIds.length) await db.delete(schema.outreachSequences).where(D.inArray(schema.outreachSequences.id, sequenceIds));
    if (companyIds.length) await db.delete(schema.prospectCompanies).where(D.inArray(schema.prospectCompanies.id, companyIds));
    if (userIds.length) await db.delete(schema.users).where(D.inArray(schema.users.id, userIds));
  });

  it("renders the first email immediately and sets status from campaign.review, not from a brief", async () => {
    const userId = await newUser("owner");

    const reviewCompanyId = await newCompany("review");
    const reviewCampaignId = await newCampaign(true);
    const reviewResult = await enroll(reviewCampaignId, [reviewCompanyId], userId);
    expect(reviewResult.added).toBe(1);
    const [reviewRow] = await db.select().from(schema.outreachEnrollments).where(D.eq(schema.outreachEnrollments.campaignId, reviewCampaignId));
    expect(reviewRow.status).toBe("draft");
    expect(reviewRow.nextSendAt).toBeNull();
    expect(unfilled(`${reviewRow.subject} ${reviewRow.body}`)).toEqual([]);

    const autoCompanyId = await newCompany("auto");
    const autoCampaignId = await newCampaign(false);
    const autoResult = await enroll(autoCampaignId, [autoCompanyId], userId);
    expect(autoResult.added).toBe(1);
    const [autoRow] = await db.select().from(schema.outreachEnrollments).where(D.eq(schema.outreachEnrollments.campaignId, autoCampaignId));
    expect(autoRow.status).toBe("active");
    expect(autoRow.nextSendAt).not.toBeNull();
    expect(unfilled(`${autoRow.subject} ${autoRow.body}`)).toEqual([]);
  });
});

describe("launchCampaign", async () => {
  const { db, schema } = await import("@/db");
  const D = await import("drizzle-orm");
  const companyIds: number[] = [];
  const userIds: number[] = [];
  const campaignIds: number[] = [];
  const { launchCampaign } = await import("@/app/(app)/prospecting/campaigns/new/actions");

  const newCompany = async (tag: string) => {
    const [c] = await db
      .insert(schema.prospectCompanies)
      .values({ name: `Launch Test ${tag}`, nameNorm: `launchtest${tag}`, domain: `launch-test-${tag}-${Date.now()}.example`, email: `info@launch-test-${tag}-${Date.now()}.example`, status: "ready", industry: `Launch Test ${tag}` })
      .returning({ id: schema.prospectCompanies.id });
    companyIds.push(c.id);
    return c.id;
  };

  afterAll(async () => {
    if (campaignIds.length) {
      const rows = await db.select({ sequenceId: schema.outreachCampaigns.sequenceId }).from(schema.outreachCampaigns).where(D.inArray(schema.outreachCampaigns.id, campaignIds));
      await db.delete(schema.outreachEnrollments).where(D.inArray(schema.outreachEnrollments.campaignId, campaignIds));
      await db.delete(schema.outreachCampaigns).where(D.inArray(schema.outreachCampaigns.id, campaignIds));
      const seqIds = rows.map((r) => r.sequenceId);
      if (seqIds.length) await db.delete(schema.outreachSequences).where(D.inArray(schema.outreachSequences.id, seqIds));
    }
    if (companyIds.length) await db.delete(schema.prospectCompanies).where(D.inArray(schema.prospectCompanies.id, companyIds));
    if (userIds.length) await db.delete(schema.users).where(D.inArray(schema.users.id, userIds));
  });

  it("creates a campaign from a picked audience and a built-now sequence, with no AI involved", async () => {
    const [u] = await db.insert(schema.users).values({ name: "Launch test owner", email: `launch-test-owner-${Date.now()}@example.test`, passwordHash: "x", role: "admin" }).returning({ id: schema.users.id });
    userIds.push(u.id);
    launchTestUser.id = u.id;
    const industry = `Launch Test created`;
    const companyId = await newCompany("created");
    await db.update(schema.prospectCompanies).set({ industry }).where(D.eq(schema.prospectCompanies.id, companyId));

    const res = await launchCampaign({
      name: "Test campaign",
      audience: { source: "prospects", industry, take: 0, onlyReady: false, onlyPersonalized: false },
      sequenceId: null,
      steps: [{ subject: "{company}: a quick question", body: DEFAULT_FIRST, delayDays: 0 }],
      mailboxIds: [],
      start: "now",
      review: true,
    });
    expect(res.error).toBeUndefined();
    expect(res.value?.added).toBe(1);
    if (res.value) campaignIds.push(res.value.campaignId);
    const [campaign] = await db.select().from(schema.outreachCampaigns).where(D.eq(schema.outreachCampaigns.id, res.value!.campaignId));
    expect(campaign.brief).toBe("");
  });

  it("deletes the sequence it just created if nobody could be added", async () => {
    const [u] = await db.insert(schema.users).values({ name: "Launch test owner 2", email: `launch-test-owner2-${Date.now()}@example.test`, passwordHash: "x", role: "admin" }).returning({ id: schema.users.id });
    userIds.push(u.id);
    launchTestUser.id = u.id;
    const industry = "Launch Test nobody qualifies here";
    // qualifies for pickedIds (a non-empty email) but pickRecipients rejects the address as not a real email, so enroll() adds nobody
    await newCompany("unusable-email");
    await db.update(schema.prospectCompanies).set({ industry, email: "not-a-real-email" }).where(D.inArray(schema.prospectCompanies.id, companyIds.slice(-1)));

    const res = await launchCampaign({
      name: "Test campaign with nobody",
      audience: { source: "prospects", industry, take: 0, onlyReady: false, onlyPersonalized: false },
      sequenceId: null,
      steps: [{ subject: "{company}: a quick question", body: DEFAULT_FIRST, delayDays: 0 }],
      mailboxIds: [],
      start: "now",
      review: true,
    });
    expect(res.error).toBeTruthy();
    const orphans = await db.select().from(schema.outreachSequences).where(D.sql`name like 'Test campaign with nobody%'`);
    expect(orphans).toHaveLength(0);
  });
});

describe("emailing existing customers", async () => {
  const { db, schema } = await import("@/db");
  const D = await import("drizzle-orm");
  const { enroll, prospectIdsForCustomers } = await import("@/lib/prospecting/outreach");
  const { launchCampaign } = await import("@/app/(app)/prospecting/campaigns/new/actions");
  const { pickedIds } = await import("@/lib/prospecting/campaign-builder");
  const crmCompanyIds: number[] = [];
  const prospectIds: number[] = [];
  const sequenceIds: number[] = [];
  const campaignIds: number[] = [];
  const userIds: number[] = [];
  const tag = `Customer Enroll Test ${Date.now()}`;

  afterAll(async () => {
    if (campaignIds.length) await db.delete(schema.outreachEnrollments).where(D.inArray(schema.outreachEnrollments.campaignId, campaignIds));
    if (campaignIds.length) await db.delete(schema.outreachCampaigns).where(D.inArray(schema.outreachCampaigns.id, campaignIds));
    if (sequenceIds.length) await db.delete(schema.outreachSequences).where(D.inArray(schema.outreachSequences.id, sequenceIds));
    if (prospectIds.length) await db.delete(schema.prospectCompanies).where(D.inArray(schema.prospectCompanies.id, prospectIds));
    if (crmCompanyIds.length) await db.delete(schema.companies).where(D.inArray(schema.companies.id, crmCompanyIds));
    if (userIds.length) await db.delete(schema.users).where(D.inArray(schema.users.id, userIds));
  });

  it("creates one bridge prospect row per customer, reused on a second call, and enroll() does not reject it as 'already in the CRM'", async () => {
    const [customer] = await db.insert(schema.companies).values({ name: tag, nameNorm: tag.toLowerCase(), email: `customer-${Date.now()}@ctest.example`, isCustomer: true }).returning({ id: schema.companies.id });
    crmCompanyIds.push(customer.id);

    const first = await prospectIdsForCustomers([customer.id]);
    expect(first).toHaveLength(1);
    prospectIds.push(first[0]);
    const again = await prospectIdsForCustomers([customer.id]);
    expect(again).toEqual(first); // same bridge row reused, not duplicated

    const [seq] = await db.insert(schema.outreachSequences).values({ name: `${tag} sequence` }).returning({ id: schema.outreachSequences.id });
    sequenceIds.push(seq.id);
    await db.insert(schema.outreachSequenceSteps).values({ sequenceId: seq.id, position: 1, delayDays: 0, subject: "Thank you", body: "{greeting}, thank you for being a customer." });
    const [u] = await db.insert(schema.users).values({ name: "Customer enroll owner", email: `customer-enroll-owner-${Date.now()}@example.test`, passwordHash: "x", role: "admin" }).returning({ id: schema.users.id });
    userIds.push(u.id);
    const [campaign] = await db.insert(schema.outreachCampaigns).values({ name: tag, sequenceId: seq.id, review: true, status: "active" }).returning({ id: schema.outreachCampaigns.id });
    campaignIds.push(campaign.id);

    const res = await enroll(campaign.id, first, u.id);
    expect(res.skipped).toEqual([]);
    expect(res.added).toBe(1);
  });

  it("never lets a customer's bridge row be picked up by a later cold industry search", async () => {
    const industry = `${tag} industry`;
    const [customer] = await db.insert(schema.companies).values({ name: `${tag} 3`, nameNorm: `${tag} 3`.toLowerCase(), email: `customer3-${Date.now()}@ctest.example`, industry, isCustomer: true }).returning({ id: schema.companies.id });
    crmCompanyIds.push(customer.id);

    const [bridgeId] = await prospectIdsForCustomers([customer.id]);
    prospectIds.push(bridgeId);

    const ids = await pickedIds({ industry, take: 0, onlyReady: false, onlyPersonalized: false });
    expect(ids).not.toContain(bridgeId);
  });

  it("launches a campaign straight to a chosen list of customers, scheduled for a future moment", async () => {
    const [customer] = await db.insert(schema.companies).values({ name: `${tag} 2`, nameNorm: `${tag} 2`.toLowerCase(), email: `customer2-${Date.now()}@ctest.example`, isCustomer: true }).returning({ id: schema.companies.id });
    crmCompanyIds.push(customer.id);
    const [u] = await db.insert(schema.users).values({ name: "Customer launch owner", email: `customer-launch-owner-${Date.now()}@example.test`, passwordHash: "x", role: "admin" }).returning({ id: schema.users.id });
    userIds.push(u.id);
    launchTestUser.id = u.id;
    const future = new Date(Date.now() + 2 * 86400_000);
    const start = future.toISOString().slice(0, 16);

    const res = await launchCampaign({
      name: `${tag} launch`,
      audience: { source: "customers", customerIds: [customer.id] },
      sequenceId: null,
      steps: [{ subject: "Thank you", body: "{greeting}, thank you for being a customer.", delayDays: 0 }],
      mailboxIds: [],
      start,
      review: true,
    });
    expect(res.error).toBeUndefined();
    expect(res.value?.added).toBe(1);
    if (res.value) campaignIds.push(res.value.campaignId);
    const [campaign] = await db.select().from(schema.outreachCampaigns).where(D.eq(schema.outreachCampaigns.id, res.value!.campaignId));
    sequenceIds.push(campaign.sequenceId);
    expect(campaign.startAt?.getTime()).toBeGreaterThan(Date.now() + 86400_000);
    const [prospectRow] = await db.select().from(schema.prospectCompanies).where(D.eq(schema.prospectCompanies.crmCompanyId, customer.id));
    prospectIds.push(prospectRow.id);
  });
});

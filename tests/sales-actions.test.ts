import "dotenv/config";
import { SignJWT } from "jose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// The actions read the session cookie and ask Next to refresh pages. Here the cookie is ours to set, and refreshing is a no-op.
let cookieValue: string | undefined;
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => (cookieValue ? { value: cookieValue } : undefined) }) }));
vi.mock("next/navigation", () => ({
  redirect: () => {
    throw new Error("redirect");
  },
  notFound: () => {
    throw new Error("notFound");
  },
}));

const live = !!process.env.DATABASE_URL && !!process.env.AUTH_SECRET;

describe.skipIf(!live)("sales actions (needs the dev database)", () => {
  let db: typeof import("@/db").db;
  let schema: typeof import("@/db").schema;
  let pool: typeof import("@/db").pool;
  let eq: typeof import("drizzle-orm").eq;
  let inArray: typeof import("drizzle-orm").inArray;
  let and: typeof import("drizzle-orm").and;
  let A: typeof import("@/app/(app)/crm/actions");
  let T: typeof import("@/app/(app)/tasks/actions");
  let userIds: number[] = [];
  let seller: number, colleague: number, outsider: number, boss: number;
  const tag = `ZZTEST${Date.now()}`;

  const sign = (id: number, name: string, role: "admin" | "sales") =>
    new SignJWT({ name, email: `${name}@example.test`, role })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(String(id))
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(new TextEncoder().encode(process.env.AUTH_SECRET));
  const as = async (id: number, name: string, role: "admin" | "sales" = "sales") => {
    cookieValue = await sign(id, name, role);
  };

  beforeAll(async () => {
    ({ db, schema, pool } = await import("@/db"));
    ({ eq, inArray, and } = await import("drizzle-orm"));
    A = await import("@/app/(app)/crm/actions");
    T = await import("@/app/(app)/tasks/actions");
    const mk = async (name: string, role: "admin" | "sales", apps: string[] | null) =>
      (await db.insert(schema.users).values({ name: `${tag}-${name}`, email: `${tag}-${name}@example.test`, passwordHash: "x", role, apps }).returning({ id: schema.users.id }))[0].id;
    seller = await mk("seller", "sales", null);
    colleague = await mk("colleague", "sales", null);
    outsider = await mk("outsider", "sales", ["procurement", "tasks"]); // no CRM app
    boss = await mk("boss", "admin", null);
    userIds = [seller, colleague, outsider, boss];
    // actions refuse to run for someone who has not punched in today
    const { dubaiToday } = await import("@/lib/dates");
    await db.insert(schema.attendancePunches).values(userIds.map((userId) => ({ userId, day: dubaiToday() })));
  });

  afterAll(async () => {
    const cs = await db.select({ id: schema.companies.id }).from(schema.companies).where(inArray(schema.companies.ownerId, userIds));
    const names = await db.select({ id: schema.companies.id, name: schema.companies.name }).from(schema.companies);
    const ids = [...new Set([...cs.map((c) => c.id), ...names.filter((n) => n.name.includes(tag)).map((n) => n.id)])];
    if (ids.length) {
      const deals = await db.select({ id: schema.deals.id }).from(schema.deals).where(inArray(schema.deals.companyId, ids));
      if (deals.length) await db.delete(schema.tasks).where(and(eq(schema.tasks.relatedType, "deal"), inArray(schema.tasks.relatedId, deals.map((d) => d.id))));
      await db.delete(schema.companies).where(inArray(schema.companies.id, ids));
    }
    await db.delete(schema.tasks).where(inArray(schema.tasks.createdBy, userIds));
    await db.delete(schema.attendancePunches).where(inArray(schema.attendancePunches.userId, userIds));
    await db.delete(schema.users).where(inArray(schema.users.id, userIds));
    await pool.end();
  });

  it("creates the company, person, deal, first log entry and a follow-up task in one go", async () => {
    await as(seller, "seller");
    const res = await A.createDeal({
      companyName: `${tag} Alpha Trading LLC`,
      emirate: "Dubai",
      contactName: "Ahmed Khan",
      contactPhone: "+971500000001",
      contactEmail: "ahmed@alpha.test",
      source: "Phone call",
      requirement: "20 laptops i5 16GB\nneeded by month end",
      valueAed: 60000,
    });
    expect(res.reusedCompany).toBeNull();
    const [deal] = await db.select().from(schema.deals).where(eq(schema.deals.id, res.id));
    expect(deal.stage).toBe("new");
    expect(deal.ownerId).toBe(seller);
    expect(deal.valueAed).toBe(60000);
    expect(deal.title).toContain("Alpha Trading");
    const acts = await db.select().from(schema.activities).where(eq(schema.activities.dealId, res.id));
    expect(acts.map((a) => a.type)).toEqual(["created"]);
    const tasks = await db.select().from(schema.tasks).where(eq(schema.tasks.relatedId, res.id));
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({ relatedType: "deal", assignedTo: seller, status: "open", priority: "high" });
    const [contact] = await db.select().from(schema.contacts).where(eq(schema.contacts.id, deal.contactId!));
    expect(contact.email).toBe("ahmed@alpha.test");
  });

  it("reuses an existing company when the name is the same apart from spelling", async () => {
    await as(seller, "seller");
    const res = await A.createDeal({ companyName: `${tag} ALPHA trading l.l.c.`, requirement: "servers" });
    expect(res.reusedCompany).toContain("Alpha Trading");
    const rows = await db.select().from(schema.companies).where(eq(schema.companies.nameNorm, (await import("@/lib/sales")).normName(`${tag} Alpha Trading`)));
    expect(rows).toHaveLength(1);
  });

  it("asks for a company", async () => {
    await as(seller, "seller");
    await expect(A.createDeal({ requirement: "x" })).rejects.toThrow(/company/i);
  });

  it("moves a brand-new deal to Contacted when a call is logged, and sets the deal's next follow-up", async () => {
    await as(seller, "seller");
    const { id } = await A.createDeal({ companyName: `${tag} Beta`, contactName: "Sara", requirement: "monitors" });
    await A.logActivity(id, { type: "call", outcome: "interested", body: "Spoke to Sara, needs 10 monitors", followUp: "2030-01-15", nextStep: "Send quote" });
    const [deal] = await db.select().from(schema.deals).where(eq(schema.deals.id, id));
    expect(deal.stage).toBe("contacted");
    expect(deal.nextStep).toBe("Send quote");
    // that morning in the UAE (work start + 30 minutes)
    expect(deal.followUpAt && new Date(deal.followUpAt.getTime() + 4 * 3600_000).toISOString().slice(0, 10)).toBe("2030-01-15");
    const acts = await db.select().from(schema.activities).where(eq(schema.activities.dealId, id));
    expect(acts.map((a) => a.type).sort()).toEqual(["call", "created", "stage"]);
    const call = acts.find((a) => a.type === "call")!;
    expect(call).toMatchObject({ outcome: "interested", contactId: deal.contactId });
    // the follow-up lives on the deal only: no extra "Follow up" task
    const tasks = await db.select().from(schema.tasks).where(eq(schema.tasks.relatedId, id));
    expect(tasks.some((t) => t.title.startsWith("Follow up"))).toBe(false);
    // a note does not count as contacting the customer, and needs no next step
    const { id: id2 } = await A.createDeal({ companyName: `${tag} Gamma`, requirement: "x" });
    await A.logActivity(id2, { type: "note", body: "internal note" });
    const [d2] = await db.select().from(schema.deals).where(eq(schema.deals.id, id2));
    expect(d2.stage).toBe("new");
  });

  it("asks how a call went and always for the next step (what and when), unless the outcome ends the deal", async () => {
    await as(seller, "seller");
    const { id } = await A.createDeal({ companyName: `${tag} Outcome`, contactName: "Omar", requirement: "switches" });
    // a new deal starts with a next step: first contact, soon
    let [d] = await db.select({ followUpAt: schema.deals.followUpAt, nextStep: schema.deals.nextStep }).from(schema.deals).where(eq(schema.deals.id, id));
    expect(d.nextStep).toBe("First contact");
    expect(d.followUpAt!.getTime()).toBeGreaterThan(Date.now());
    await expect(A.logActivity(id, { type: "call", body: "rang" })).rejects.toThrow(/how the call went/i);
    await expect(A.logActivity(id, { type: "call", outcome: "no_answer" })).rejects.toThrow(/next step/i);
    await expect(A.logActivity(id, { type: "email", body: "sent the brochure" })).rejects.toThrow(/next step/i);
    await expect(A.logActivity(id, { type: "call", outcome: "no_answer", followUpAt: "2001-01-01T08:00:00Z", nextStep: "Call back" })).rejects.toThrow(/future/i);
    const later = new Date(Date.now() + 3 * 86400_000).toISOString();
    await expect(A.logActivity(id, { type: "call", outcome: "no_answer", followUpAt: later })).rejects.toThrow(/what the next step is/i);
    // an outcome alone is enough text; the body reads as the outcome, with the next step under it
    expect(await A.logActivity(id, { type: "call", outcome: "no_answer", followUpAt: later, nextStep: "Call back" })).toEqual({ followUpAt: later });
    const [act] = await db.select().from(schema.activities).where(and(eq(schema.activities.dealId, id), eq(schema.activities.type, "call")));
    expect(act.outcome).toBe("no_answer");
    expect(act.body).toMatch(/^No answer\.\nNext step: Call back · /);
    // even with a follow-up already planned, talking to them sets the next one
    await expect(A.logActivity(id, { type: "whatsapp", body: "sent specs" })).rejects.toThrow(/next step/i);
    // not interested ends it: no next step needed, the old one stays until the deal is closed
    await A.logActivity(id, { type: "call", outcome: "not_interested", body: "bought elsewhere" });
    [d] = await db.select({ followUpAt: schema.deals.followUpAt, nextStep: schema.deals.nextStep }).from(schema.deals).where(eq(schema.deals.id, id));
    expect(d).toMatchObject({ nextStep: "Call back" });
    expect(d.followUpAt?.toISOString()).toBe(later);
  });

  it("keeps a next step on every open deal, gates Quoted and Negotiation, and logs every edit old → new", async () => {
    await as(seller, "seller");
    const { id } = await A.createDeal({ companyName: `${tag} Gates`, requirement: "racks" });
    const changes = async () => (await db.select().from(schema.activities).where(and(eq(schema.activities.dealId, id), eq(schema.activities.type, "change")))).map((a) => a.body);
    // clearing the next step is refused; a no-op edit writes nothing
    await expect(A.updateDeal(id, { followUpAt: "" })).rejects.toThrow(/always has a next step/i);
    await expect(A.updateDeal(id, { nextStep: "" })).rejects.toThrow(/always has a next step/i);
    await A.updateDeal(id, { title: (await db.select().from(schema.deals).where(eq(schema.deals.id, id)))[0].title });
    expect(await changes()).toEqual([]);
    // edits are written as old → new, in one row
    await A.updateDeal(id, { valueAed: 12500, expectedClose: "2030-02-20", source: "Referral" });
    const [row] = await changes();
    expect(row).toMatch(/Value none → AED 12,500/);
    expect(row).toMatch(/Close date none → 20 Feb 2030/);
    expect(row).toMatch(/Source none → Referral/);
    // a Details save leaves the requirement alone (it used to blank it), and a requirement save leaves the source
    await A.updateDeal(id, { requirement: "42U racks" });
    expect((await db.select().from(schema.deals).where(eq(schema.deals.id, id)))[0]).toMatchObject({ requirement: "42U racks", source: "Referral" });
    // the qualification checklist too
    await A.setChecks(id, { need: true, budget: true });
    expect((await changes()).some((b) => /Qualification ticked: /.test(b))).toBe(true);
    // Negotiation needs a value and a close date: this deal has both, and a next step (from creation)
    expect(await A.moveDeal(id, "negotiation")).toEqual({ need: [] });
    // a deal with no value cannot go to Quoted: nothing moves, the missing piece is named
    const { id: bare } = await A.createDeal({ companyName: `${tag} Bare`, requirement: "x" });
    const r = await A.moveDeal(bare, "quoted");
    expect(r.need).toEqual(["value"]);
    expect((await db.select().from(schema.deals).where(eq(schema.deals.id, bare)))[0].stage).toBe("new");
    // given in the same move, it goes, and the value shows as a change
    expect(await A.moveDeal(bare, "quoted", "", { valueAed: 900 })).toEqual({ need: [] });
    const [moved] = await db.select().from(schema.deals).where(eq(schema.deals.id, bare));
    expect(moved).toMatchObject({ stage: "quoted", valueAed: 900 });
    // a bulk move cannot ask, so a deal missing something is skipped with the reason
    const bulk = await A.bulkMoveDeals([bare], "negotiation");
    expect(bulk.done).toBe(0);
    expect(bulk.skipped.join()).toMatch(/expected close date/);
  });

  it("needs a reason to mark a deal lost, records closing, and clears it when reopened", async () => {
    await as(seller, "seller");
    const { id } = await A.createDeal({ companyName: `${tag} Delta`, requirement: "x" });
    await expect(A.moveDeal(id, "lost")).rejects.toThrow(/reason/i);
    await expect(A.moveDeal(id, "nonsense")).rejects.toThrow(/stage/i);
    await A.moveDeal(id, "lost", "Price too high");
    let [d] = await db.select().from(schema.deals).where(eq(schema.deals.id, id));
    expect(d).toMatchObject({ stage: "lost", lostReason: "Price too high" });
    expect(d.closedAt).not.toBeNull();
    // lost cleared the next step; reopening asks for it (and Negotiation's value and close date)
    expect(d).toMatchObject({ followUpAt: null, nextStep: "" });
    expect((await A.moveDeal(id, "negotiation")).need).toEqual(["next", "value", "close"]);
    const soon = new Date(Date.now() + 86400_000).toISOString();
    expect(await A.moveDeal(id, "negotiation", "", { followUpAt: soon, nextStep: "Get decision", valueAed: 5000, expectedClose: "2030-03-01" })).toEqual({ need: [] });
    [d] = await db.select().from(schema.deals).where(eq(schema.deals.id, id));
    expect(d).toMatchObject({ stage: "negotiation", lostReason: "", nextStep: "Get decision", valueAed: 5000 });
    expect(d.closedAt).toBeNull();
    await A.moveDeal(id, "won");
    [d] = await db.select().from(schema.deals).where(eq(schema.deals.id, id));
    expect(d.stage).toBe("won");
    expect(d.closedAt).not.toBeNull();
    const stageLogs = (await db.select().from(schema.activities).where(eq(schema.activities.dealId, id))).filter((a) => a.type === "stage");
    expect(stageLogs).toHaveLength(3);
    expect(stageLogs.some((a) => a.body.includes("Price too high"))).toBe(true);
  });

  it("keeps only the known checklist items", async () => {
    await as(seller, "seller");
    const { id } = await A.createDeal({ companyName: `${tag} Epsilon`, requirement: "x" });
    await A.setChecks(id, { need: true, trn: true, hacker: true, budget: false } as Record<string, boolean>);
    const [d] = await db.select().from(schema.deals).where(eq(schema.deals.id, id));
    expect(d.checks).toEqual({ need: true, trn: true });
  });

  it("does not allow the same company twice, even with different punctuation", async () => {
    await as(seller, "seller");
    const id = await A.createCompany({ phone: `+97150${1000000 + Math.floor(Math.random() * 8999999)}`, name: `${tag} Zeta Contracting` });
    await expect(A.createCompany({ phone: `+97150${1000000 + Math.floor(Math.random() * 8999999)}`, name: `${tag} zeta contracting llc` })).rejects.toThrow(/already/i);
    const other = await A.createCompany({ phone: `+97150${1000000 + Math.floor(Math.random() * 8999999)}`, name: `${tag} Eta Contracting` });
    await expect(A.updateCompany(other, { name: `${tag} Zeta Contracting` })).rejects.toThrow(/already exists/i);
    await A.updateCompany(id, { phone: `+97150${1000000 + Math.floor(Math.random() * 8999999)}`, name: `${tag} Zeta Contracting`, emirate: "Sharjah" }); // saving itself is fine
  });

  it("rejects a bad email on a contact", async () => {
    await as(seller, "seller");
    const cid = await A.createCompany({ phone: `+97150${1000000 + Math.floor(Math.random() * 8999999)}`, name: `${tag} Theta` });
    await expect(A.createContact(cid, { name: "Bad", email: "not-an-email" })).rejects.toThrow(/email/i);
    await A.createContact(cid, { name: "Good", email: "good@theta.test", isDecisionMaker: true });
  });

  it("blocks everything for a user without the Sales app", async () => {
    await as(outsider, "outsider");
    await expect(A.createDeal({ companyName: `${tag} Nope`, requirement: "x" })).rejects.toThrow(/access/i);
    await expect(A.createCompany({ phone: `+97150${1000000 + Math.floor(Math.random() * 8999999)}`, name: `${tag} Nope2` })).rejects.toThrow(/access/i);
    await expect(A.moveDeal(1, "won")).rejects.toThrow(/access/i);
    await expect(T.createTask({ title: "x", related: { type: "deal", id: 1 } })).rejects.toThrow(/access/i);
  });

  it("lets only the owner or an admin delete a deal, and removes its tasks", async () => {
    await as(seller, "seller");
    const { id } = await A.createDeal({ companyName: `${tag} Iota`, requirement: "x" });
    await as(colleague, "colleague");
    // a deal you are not on is hidden from you, so you cannot delete it either
    await expect(A.deleteDeal(id)).rejects.toThrow(/not assigned to you/);
    await as(seller, "seller");
    await A.deleteDeal(id);
    expect(await db.select().from(schema.deals).where(eq(schema.deals.id, id))).toHaveLength(0);
    expect(await db.select().from(schema.tasks).where(eq(schema.tasks.relatedId, id))).toHaveLength(0);
  });

  it("lets only an admin delete a company", async () => {
    await as(seller, "seller");
    const cid = await A.createCompany({ phone: `+97150${1000000 + Math.floor(Math.random() * 8999999)}`, name: `${tag} Kappa` });
    await expect(A.deleteCompany(cid)).rejects.toThrow(/admin/i);
    await as(boss, "boss", "admin");
    await A.deleteCompany(cid);
    expect(await db.select().from(schema.companies).where(eq(schema.companies.id, cid))).toHaveLength(0);
  });

  it("can give a deal to several people, main owner first, and only people who can open Sales", async () => {
    // sharing a deal is for admins (and "All data" users)
    await as(boss, "boss", "admin");
    const { id } = await A.createDeal({ companyName: `${tag} Mu`, requirement: "x", ownerIds: [colleague, seller] });
    let rows = await db.select().from(schema.dealAssignees).where(eq(schema.dealAssignees.dealId, id));
    expect(rows.sort((a, b) => a.position - b.position).map((r) => r.userId)).toEqual([colleague, seller]);
    let [d] = await db.select().from(schema.deals).where(eq(schema.deals.id, id));
    expect(d.ownerId).toBe(colleague);
    // the follow-up task goes to the main owner
    const task = (await db.select().from(schema.tasks).where(eq(schema.tasks.relatedId, id)))[0];
    expect(task.assignedTo).toBe(colleague);

    await A.setAssignees(id, [boss, seller, colleague]);
    rows = await db.select().from(schema.dealAssignees).where(eq(schema.dealAssignees.dealId, id));
    expect(rows.sort((a, b) => a.position - b.position).map((r) => r.userId)).toEqual([boss, seller, colleague]);
    [d] = await db.select().from(schema.deals).where(eq(schema.deals.id, id));
    expect(d.ownerId).toBe(boss);
    const note = (await db.select().from(schema.activities).where(eq(schema.activities.dealId, id))).find((a) => a.body.startsWith("Assigned to"));
    expect(note?.body).toContain("seller");

    await expect(A.setAssignees(id, [outsider])).rejects.toThrow(/cannot work on Sales/);
    await expect(A.createDeal({ companyName: `${tag} Nu`, requirement: "x", ownerIds: [outsider] })).rejects.toThrow(/cannot work on Sales/);

    await A.setAssignees(id, []);
    [d] = await db.select().from(schema.deals).where(eq(schema.deals.id, id));
    expect(d.ownerId).toBeNull();
    expect(await db.select().from(schema.dealAssignees).where(eq(schema.dealAssignees.dealId, id))).toHaveLength(0);
  });

  it("lists deals for everyone assigned, not only the main owner", async () => {
    await as(boss, "boss", "admin");
    const { listDeals } = await import("@/lib/sales-data");
    const all = { id: boss, seesAll: true };
    const { id } = await A.createDeal({ companyName: `${tag} Xi`, requirement: "x", ownerIds: [colleague, seller] });
    expect((await listDeals(all, { memberId: seller })).some((d) => d.id === id)).toBe(true);
    expect((await listDeals(all, { memberId: colleague })).some((d) => d.id === id)).toBe(true);
    expect((await listDeals(all, { memberId: boss })).some((d) => d.id === id)).toBe(false);
    const row = (await listDeals(all, { memberId: seller })).find((d) => d.id === id)!;
    expect(row.assignees.map((a) => a.id)).toEqual([colleague, seller]);
  });

  it("pages deals by stage and counts them per stage without loading them", async () => {
    await as(boss, "boss", "admin");
    const { listDeals, dealStageStats } = await import("@/lib/sales-data");
    const all = { id: boss, seesAll: true };
    const before = (await dealStageStats(all, { memberId: colleague })).negotiation ?? { count: 0, value: 0 };
    for (const n of [1, 2, 3]) await A.createDeal({ companyName: `${tag} Page${n}`, requirement: "x", stage: "negotiation", valueAed: 100 * n, ownerIds: [colleague] });
    const after = (await dealStageStats(all, { memberId: colleague })).negotiation!;
    expect(after.count).toBe(before.count + 3);
    expect(after.value).toBeCloseTo(before.value + 600);
    // two pages never overlap, and together hold what the count says (up to the 4 asked for)
    const f = { memberId: colleague, stages: ["negotiation" as const] };
    const p1 = await listDeals(all, { ...f, limit: 2, offset: 0 });
    const p2 = await listDeals(all, { ...f, limit: 2, offset: 2 });
    expect(p1).toHaveLength(2);
    expect(p2.filter((d) => p1.some((x) => x.id === d.id))).toHaveLength(0);
    expect(p1.length + p2.length).toBe(Math.min(4, after.count));
    expect([...p1, ...p2].every((d) => d.stage === "negotiation")).toBe(true);
    // an empty stage list matches nothing rather than everything
    expect(await listDeals(all, { stages: [] })).toHaveLength(0);
  });

  it("bulk actions change only the deals the person may work on, and say why the rest were skipped", async () => {
    await as(colleague, "colleague");
    const { id: hidden } = await A.createDeal({ companyName: `${tag} BulkHidden`, requirement: "x" });
    await as(seller, "seller");
    const { id: a } = await A.createDeal({ companyName: `${tag} BulkA`, requirement: "x" });
    const { id: b } = await A.createDeal({ companyName: `${tag} BulkB`, requirement: "x" });

    const moved = await A.bulkMoveDeals([a, b, hidden], "requirement");
    expect(moved.done).toBe(2);
    expect(moved.skipped).toHaveLength(1);
    // a deal the seller cannot see is named by number only, never by its title
    expect(moved.skipped[0]).toContain(`Deal #${hidden}`);
    expect(moved.skipped[0]).not.toContain("BulkHidden");
    const stages = await db.select({ id: schema.deals.id, stage: schema.deals.stage }).from(schema.deals).where(inArray(schema.deals.id, [a, b, hidden]));
    expect(stages.find((d) => d.id === a)?.stage).toBe("requirement");
    expect(stages.find((d) => d.id === hidden)?.stage).toBe("new");
    // the timeline gets the move, as for a single deal
    const log = await db.select().from(schema.activities).where(eq(schema.activities.dealId, a));
    expect(log.some((x) => x.type === "stage" && x.body.includes("Qualified"))).toBe(true);

    expect((await A.bulkMoveDeals([a], "won")).error).toBeTruthy();
    expect((await A.bulkMoveDeals([a], "lost")).error).toMatch(/reason/);
    expect((await A.bulkMoveDeals([], "requirement")).error).toBeTruthy();
    const lost = await A.bulkMoveDeals([a, b], "lost", "No response");
    expect(lost.done).toBe(2);
    const [la] = await db.select().from(schema.deals).where(eq(schema.deals.id, a));
    expect(la.lostReason).toBe("No response");

    // only admins / "All data" change teams
    expect((await A.bulkAddAssignee([a], colleague)).error).toMatch(/admin/);
    await as(boss, "boss", "admin");
    const added = await A.bulkAddAssignee([a, b], colleague);
    expect(added.done).toBe(2);
    const team = await db.select().from(schema.dealAssignees).where(eq(schema.dealAssignees.dealId, a));
    expect(team.map((t) => t.userId).sort()).toEqual([seller, colleague].sort());
    // adding someone already on the team changes nothing
    expect((await A.bulkAddAssignee([a], colleague)).done).toBe(1);
    expect(await db.select().from(schema.dealAssignees).where(eq(schema.dealAssignees.dealId, a))).toHaveLength(2);

    await as(seller, "seller");
    const gone = await A.bulkDeleteDeals([a, b, hidden]);
    expect(gone.done).toBe(2);
    expect(gone.skipped).toHaveLength(1);
    expect(await db.select().from(schema.deals).where(inArray(schema.deals.id, [a, b]))).toHaveLength(0);
    expect(await db.select().from(schema.deals).where(eq(schema.deals.id, hidden))).toHaveLength(1);
    expect((await A.bulkDeleteCompanies([1])).error).toMatch(/admin/);
  });

  it("starts a deal at the column's stage (and skips the contact-them-today task)", async () => {
    await as(seller, "seller");
    const { id } = await A.createDeal({ companyName: `${tag} Omicron`, requirement: "x", stage: "sourcing" });
    const [d] = await db.select().from(schema.deals).where(eq(schema.deals.id, id));
    expect(d.stage).toBe("sourcing");
    expect(await db.select().from(schema.tasks).where(eq(schema.tasks.relatedId, id))).toHaveLength(0);
    const log = (await db.select().from(schema.activities).where(eq(schema.activities.dealId, id)))[0];
    expect(log.body).toContain("Pricing");
    // a closed stage cannot be a starting stage
    const { id: id2 } = await A.createDeal({ companyName: `${tag} Pi`, requirement: "x", stage: "won" });
    const [d2] = await db.select().from(schema.deals).where(eq(schema.deals.id, id2));
    expect(d2.stage).toBe("new");
  });

  it("lets anyone on the deal delete it", async () => {
    await as(boss, "boss", "admin");
    const { id } = await A.createDeal({ companyName: `${tag} Rho`, requirement: "x", ownerIds: [seller, colleague] });
    await as(colleague, "colleague");
    await A.deleteDeal(id);
    expect(await db.select().from(schema.deals).where(eq(schema.deals.id, id))).toHaveLength(0);
  });

  it("attaches a follow-up task to a deal from the Tasks app", async () => {
    await as(seller, "seller");
    const { id } = await A.createDeal({ companyName: `${tag} Lambda`, requirement: "x" });
    await T.createTask({ title: "Send brochure", dueDate: "2030-02-01", related: { type: "deal", id } });
    const rows = await db.select().from(schema.tasks).where(eq(schema.tasks.relatedId, id));
    expect(rows.map((t) => t.title).sort()).toContain("Send brochure");
    await expect(T.createTask({ title: "ghost", related: { type: "deal", id: 99999999 } })).rejects.toThrow(/does not exist/);
  });
});

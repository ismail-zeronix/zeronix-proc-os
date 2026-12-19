import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { rightsOf } from "@/lib/access/resolve";
import type { Access } from "@/lib/auth/session";
import { FEATURES, type FeatureKey } from "@/modules";
import { pagesFor, settingsEntry } from "@/modules/menu";
import { navAppOf, navFor, tabOn } from "@/modules/nav";
import { ROLES } from "@/modules/roles";
import type { RoleKey } from "@/modules/roles";
import { homeKind } from "@/app/(app)/(home)/homes/kind";
import { closeAdmin, createTestOrg } from "./helpers/orgs";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
const jar = vi.hoisted(() => ({ value: undefined as string | undefined }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => (jar.value ? { value: jar.value } : undefined) }), headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  redirect: () => {
    throw new Error("redirect");
  },
  notFound: () => {
    throw new Error("notFound");
  },
}));
const mockOrg = vi.hoisted(() => ({ id: 0 }));
// every query runs in the throwaway organisation of the moment
vi.mock("@/db/org-context", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/db/org-context")>();
  const org = () => real.explicitOrgId() ?? (mockOrg.id || 1);
  return { ...real, resolveOrgId: async () => org(), resolveScope: async () => ({ org: org(), readOnly: false }) };
});

const ALL = new Set(FEATURES.map((f) => f.key));
const without = (...off: string[]) => new Set([...ALL].filter((k) => !off.includes(k)));
const holds = (role: RoleKey, features: ReadonlySet<FeatureKey> = ALL) => ({ rights: rightsOf(role, null, features), features });
const person = (id: number, role: RoleKey, seesAll: boolean, orgId: number, features: ReadonlySet<FeatureKey> = ALL): Access => ({
  user: { id, name: `u${id}`, email: `u${id}@example.test`, role, sv: 0, org: orgId, support: null },
  orgId,
  role: { key: role, label: role },
  admin: role === "owner" || role === "admin",
  features,
  rights: rightsOf(role, null, features),
  vat: true,
  seesAll,
  support: null,
});

describe("which home each person gets (homes/kind.ts)", () => {
  it("gives each ready role its own home", () => {
    expect(homeKind(holdsOf("owner"), "company")).toBe("company");
    expect(homeKind(holdsOf("admin"), "company")).toBe("company");
    expect(homeKind(holdsOf("sales"), "company")).toBe("sales");
    expect(homeKind(holdsOf("accountant"), "company")).toBe("money");
    expect(homeKind(holdsOf("store"), "company")).toBe("store");
  });

  it("lets only the owner and admins switch to their own day, and only when they sell", () => {
    expect(homeKind(holdsOf("owner"), "mine")).toBe("sales");
    expect(homeKind(holdsOf("admin"), "mine")).toBe("sales");
    expect(homeKind(holdsOf("accountant"), "mine")).toBe("money");
    expect(homeKind(holdsOf("store"), "mine")).toBe("store");
    // an admin whose company has no sales apps stays on the company home
    expect(homeKind({ role: { key: "admin", label: "Admin" }, rights: new Set() }, "mine")).toBe("company");
  });

  it("follows the ready role behind a company's own role, whatever its name", () => {
    expect(homeKind({ role: { key: "sales", label: "Field sales" }, rights: holds("sales").rights }, "company")).toBe("sales");
    expect(homeKind({ role: { key: "accountant", label: "Bookkeeper" }, rights: holds("accountant").rights }, "company")).toBe("money");
  });

  function holdsOf(role: RoleKey) {
    return { role: { key: role, label: role }, rights: holds(role).rights };
  }
});

describe("the menu of apps and its tabs (modules/nav.ts)", () => {
  const featureSets: [string, ReadonlySet<FeatureKey>][] = [
    ["every feature", ALL],
    ["no features (Basic)", new Set()],
    ["no crm, stock or chat", without("crm", "stock", "chat")],
  ];
  const appsOf = (role: RoleKey, f?: ReadonlySet<FeatureKey>) => navFor(holds(role, f)).flatMap((g) => g.apps);
  const app = (role: RoleKey, key: string, f?: ReadonlySet<FeatureKey>) => appsOf(role, f).find((a) => a.key === key);

  it("gives every page a person may open one app and one lit tab, for every role and feature set", () => {
    for (const r of ROLES)
      for (const [name, f] of featureSets) {
        const h = holds(r.key, f);
        const groups = navFor(h);
        for (const p of pagesFor(h)) {
          if (p.href === "/chat") continue; // in the top bar, not in the menu
          const a = navAppOf(groups, p.href);
          expect(a, `${r.key}, ${name}: ${p.href}`).toBeTruthy();
          if (a!.tabs.length) expect(a!.tabs.filter((t) => tabOn(t, p.href)), `${r.key}, ${name}: ${p.href}`).toHaveLength(1);
        }
      }
  });

  it("shows no app twice, and opens each one on one of its own pages", () => {
    for (const r of ROLES)
      for (const [name, f] of featureSets) {
        const list = appsOf(r.key, f);
        expect(new Set(list.map((a) => a.key)).size, `${r.key}, ${name}`).toBe(list.length);
        for (const a of list) if (a.tabs.length) expect(a.tabs.map((t) => t.href), `${r.key}, ${name}: ${a.key}`).toContain(a.href);
      }
  });

  it("hides an app whose feature is off, and an app the person may not open", () => {
    for (const [key, feature] of [["deals", "crm"], ["projects", "projects"], ["tasks", "tasks"], ["files", "files"], ["attendance", "attendance"]]) {
      expect(app("owner", key), key).toBeTruthy();
      expect(app("owner", key, without(feature)), key).toBeUndefined();
    }
    expect(app("sales", "purchases")).toBeUndefined();
    expect(app("store", "accounting")).toBeUndefined();
  });

  it("opens an app on its Overview, and on a page the person may open when its figures are closed to them", () => {
    expect(app("owner", "sales")).toMatchObject({ label: "Sales", href: "/sales" });
    expect(app("owner", "sales")!.tabs[0].label).toBe("Overview");
    expect(app("owner", "purchases")?.href).toBe("/purchases");
    expect(app("owner", "accounting")?.href).toBe("/accounting");
    for (const r of ROLES) {
      const h = holds(r.key);
      const tabs = navFor(h).flatMap((g) => g.apps.flatMap((a) => a.tabs.map((t) => t.href)));
      if (!h.rights.has("invoices.see")) expect(tabs, r.key).not.toContain("/sales");
      if (!h.rights.has("bills.see")) expect(tabs, r.key).not.toContain("/purchases");
      if (!h.rights.has("stock.see")) expect(tabs, r.key).not.toContain("/inventory");
      if (!h.rights.has("reports.see")) expect(tabs, r.key).not.toContain("/accounting");
    }
  });

  it("names an app for what it holds: Inventory or Items, and Orders for the store keeper", () => {
    expect(app("owner", "items")).toMatchObject({ label: "Inventory", href: "/inventory" });
    expect(app("owner", "items", without("stock"))).toMatchObject({ label: "Items", href: "/items", tabs: [] });
    expect(app("store", "sales")).toMatchObject({ label: "Orders", href: "/orders" });
    expect(app("store", "sales")!.tabs.map((t) => t.label)).toEqual(["Orders", "Customers"]);
  });

  it("finds the app of a record's address, and nothing for pages outside the menu", () => {
    const g = navFor(holds("owner"));
    expect(navAppOf(g, "/")?.key).toBe("home");
    expect(navAppOf(g, "/invoices/12")?.key).toBe("sales");
    expect(navAppOf(g, "/credit-notes/3")?.key).toBe("sales");
    expect(navAppOf(g, "/crm/deals/4")?.key).toBe("deals");
    expect(navAppOf(g, "/debit-notes/2")?.key).toBe("purchases");
    // a contact belongs to CRM when the person has it; Sales only borrows the address
    expect(navAppOf(g, "/contacts/3")?.key).toBe("deals");
    expect(navAppOf(g, "/customers/3")?.key).toBe("sales");
    expect(navAppOf(g, "/suppliers/3")?.key).toBe("purchases");
    expect(navAppOf(g, "/settings/people")).toBeUndefined();
    expect(navAppOf(g, "/notifications")).toBeUndefined();
    // a page this person may not open has no app in their menu
    expect(navAppOf(navFor(holds("store")), "/invoices/12")).toBeUndefined();
  });

  it("adds an app's counts up on the app", () => {
    const of = navFor(holds("owner"), { overdue: 2, toInvoice: 1, billsDue: 3 }).flatMap((x) => x.apps);
    expect(of.find((a) => a.key === "sales")).toMatchObject({ badge: 3, hint: "1 orders waiting for an invoice, 2 late invoices" });
    expect(of.find((a) => a.key === "purchases")?.badge).toBe(3);
    expect(of.find((a) => a.key === "deals")?.badge).toBeUndefined();
  });

  it("keeps Settings for those who may see it", () => {
    expect(settingsEntry(holds("owner"))).toHaveLength(1);
    expect(settingsEntry(holds("sales"))).toHaveLength(0);
  });
});

const live = !!process.env.DATABASE_URL && !!process.env.AUTH_SECRET;

describe.skipIf(!live)("home data for one person (throwaway organisations)", () => {
  let db: typeof import("@/db").db;
  let schema: typeof import("@/db").schema;
  let H: typeof import("@/lib/home-data");
  let orgA = 0, orgB = 0, ali = 0, sara = 0, boss = 0, aliDeal = 0, saraDeal = 0, aliTask = 0, saraTask = 0;
  const tag = `ZZHOME${Date.now()}`;
  const yesterday = new Date(Date.now() - 24 * 3600_000);

  beforeAll(async () => {
    ({ db, schema } = await import("@/db"));
    H = await import("@/lib/home-data");
    orgA = (await createTestOrg({ name: `${tag} A` }))[0].id;
    orgB = (await createTestOrg({ name: `${tag} B` }))[0].id;
    mockOrg.id = orgA;
    const mk = async (name: string, role: "admin" | "sales", target: number | null = null) =>
      (await db.insert(schema.users).values({ name: `${tag}-${name}`, email: `${tag}-${name}@example.test`, passwordHash: "x", role, dataScope: "own", monthlyTarget: target }).returning({ id: schema.users.id }))[0].id;
    ali = await mk("ali", "sales", 1000);
    sara = await mk("sara", "sales");
    boss = await mk("boss", "admin");
    const company = (await db.insert(schema.contacts).values({ name: `${tag} Customer`, nameNorm: `${tag.toLowerCase()} customer` }).returning({ id: schema.contacts.id }))[0].id;
    const deal = async (title: string, who: number) => {
      const id = (await db.insert(schema.deals).values({ title, companyId: company, stage: "contacted", ownerId: who, valueAed: 500, followUpAt: yesterday }).returning({ id: schema.deals.id }))[0].id;
      await db.insert(schema.dealAssignees).values({ dealId: id, userId: who });
      return id;
    };
    aliDeal = await deal(`${tag} Ali's deal`, ali);
    saraDeal = await deal(`${tag} Sara's deal`, sara);
    const task = async (title: string, who: number) =>
      (await db.insert(schema.tasks).values({ title, assignedTo: who, createdBy: boss, dueDate: yesterday.toISOString().slice(0, 10) }).returning({ id: schema.tasks.id }))[0].id;
    aliTask = await task(`${tag} Ali's task`, ali);
    saraTask = await task(`${tag} Sara's task`, sara);
  });

  afterAll(async () => {
    mockOrg.id = 0;
    await closeAdmin();
  });

  it("lists only this person's own follow-ups and tasks when they see their own records", async () => {
    const todo = await H.todoFor(person(ali, "sales", false, orgA));
    const keys = todo.map((t) => t.key);
    expect(keys).toContain(`d${aliDeal}`);
    expect(keys).toContain(`t${aliTask}`);
    expect(keys).not.toContain(`d${saraDeal}`);
    expect(keys).not.toContain(`t${saraTask}`);
    expect(todo.find((t) => t.key === `d${aliDeal}`)?.late).toBeGreaterThanOrEqual(1);
  });

  it("leaves out what the company has switched off", async () => {
    const todo = await H.todoFor(person(ali, "sales", false, orgA, without("crm", "tasks")));
    expect(todo.some((t) => t.kind === "follow" || t.kind === "task")).toBe(false);
  });

  it("counts only the person's own deals on Mine, and all of them on the company view", async () => {
    expect((await H.openDeals({ id: ali, seesAll: false })).count).toBe(1);
    expect((await H.openDeals({ id: boss, seesAll: false })).count).toBe(0);
    expect((await H.openDeals({ id: boss, seesAll: true })).count).toBe(2);
  });

  it("keeps a monthly target inside its own company", async () => {
    expect((await H.myMonth(ali)).target).toBe(1000);
    expect((await H.teamThisMonth()).some((r) => r.id === ali)).toBe(true);
    mockOrg.id = orgB;
    try {
      expect((await H.myMonth(ali)).target).toBeNull();
      expect((await H.teamThisMonth()).some((r) => r.id === ali)).toBe(false);
    } finally {
      mockOrg.id = orgA;
    }
  });
});

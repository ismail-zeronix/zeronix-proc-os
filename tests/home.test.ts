import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { rightsOf } from "@/lib/access/resolve";
import type { Access } from "@/lib/auth/session";
import { FEATURES, type FeatureKey } from "@/modules";
import { homeAppsFor } from "@/modules/home-apps";
import { appOf, createsIn, menuFor, pagesFor, settingsEntry } from "@/modules/menu";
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

describe("the app strip (modules/home-apps.ts)", () => {
  const keys = (role: RoleKey, f?: ReadonlySet<FeatureKey>) => homeAppsFor(holds(role, f)).map((a) => a.key);

  it("hides an app whose feature is switched off", () => {
    expect(keys("owner")).toEqual(expect.arrayContaining(["deals", "items", "attendance", "chat", "tasks"]));
    expect(keys("owner", without("crm"))).not.toContain("deals");
    // with stock off the item list stays (it is core): Items then opens the list in place of the stock
    const items = (f?: ReadonlySet<FeatureKey>) => homeAppsFor(holds("owner", f)).find((a) => a.key === "items");
    expect(items()).toMatchObject({ label: "Items", href: "/stock" });
    expect(items(without("stock"))).toMatchObject({ label: "Items", href: "/items" });
    expect(keys("owner", without("projects"))).not.toContain("projects");
    expect(keys("owner", without("files"))).not.toContain("files");
    expect(keys("owner", without("attendance"))).not.toContain("attendance");
    expect(keys("owner", without("chat"))).not.toContain("chat");
    expect(keys("owner", without("tasks"))).not.toContain("tasks");
  });

  it("shows each person only the apps they may open, Settings last and for those who change settings", () => {
    const owner = keys("owner");
    expect(owner.at(-1)).toBe("settings");
    expect(keys("sales")).not.toContain("purchases");
    expect(keys("sales")).not.toContain("settings");
    expect(keys("store")).not.toContain("accounting");
    const store = homeAppsFor(holds("store"));
    // the store sees orders, not invoices: the Sales icon is named for what opens
    expect(store.find((a) => a.key === "sales")?.label).toBe("Orders");
  });

  it("links every icon to a page of the menu", () => {
    for (const role of ["owner", "admin", "sales", "accountant", "store"] as RoleKey[]) for (const a of homeAppsFor(holds(role))) expect(a.href.startsWith("/"), `${role} ${a.key}`).toBe(true);
  });
});

describe("the menu's rail and panel (modules/menu.ts)", () => {
  const featureSets: [string, ReadonlySet<FeatureKey>][] = [
    ["every feature", ALL],
    ["no features (Basic)", new Set()],
    ["no crm, stock or chat", without("crm", "stock", "chat")],
  ];

  it("puts every page a person may open in exactly one app, for every role and feature set", () => {
    for (const r of ROLES)
      for (const [name, f] of featureSets) {
        const h = holds(r.key, f);
        const shown = menuFor(h).flatMap((e) => (e.key === "home" ? [] : (e.pages ?? [e]).map((p) => p.href!)));
        const open = pagesFor(h).map((p) => p.href);
        expect(shown.sort(), `${r.key}, ${name}`).toEqual([...open].sort());
        expect(new Set(shown).size, `${r.key}, ${name}: a page twice`).toBe(shown.length);
      }
  });

  it("opens each app on a page of its own, and lists pages only when there is more than one", () => {
    for (const r of ROLES)
      for (const e of menuFor(holds(r.key))) {
        if (e.pages) {
          expect(e.pages.length, `${r.key} ${e.key}`).toBeGreaterThan(1);
          expect(e.pages.map((p) => p.href)).toContain(e.href);
        } else expect(e.href, `${r.key} ${e.key}`).toBeTruthy();
      }
  });

  it("gives Deals its own icon, apart from Sales", () => {
    const m = menuFor(holds("owner"));
    expect(m.find((e) => e.key === "deals")?.href).toBe("/crm");
    expect(m.find((e) => e.key === "sales")?.pages?.some((p) => p.href === "/crm")).toBe(false);
    expect(menuFor(holds("owner", without("crm"))).some((e) => e.key === "deals")).toBe(false);
  });

  it("finds the app of a record's address, and nothing for pages outside the menu", () => {
    const m = menuFor(holds("owner"));
    expect(appOf(m, "/invoices/12")?.key).toBe("sales");
    expect(appOf(m, "/credit-notes/3")?.key).toBe("sales");
    expect(appOf(m, "/crm/deals/4")?.key).toBe("deals");
    expect(appOf(m, "/bills")?.key).toBe("purchases");
    expect(appOf(m, "/")).toBeUndefined();
    expect(appOf(m, "/settings/people")).toBeUndefined();
    // a page this person may not open has no app in their menu
    expect(appOf(menuFor(holds("store")), "/invoices/12")).toBeUndefined();
  });

  it("offers inside an app only what this person may make there", () => {
    expect(createsIn(holds("owner"), "sales").map((c) => c.key)).toEqual(expect.arrayContaining(["quote", "invoice"]));
    expect(createsIn(holds("owner"), "sales").some((c) => c.key === "bill")).toBe(false);
    expect(createsIn(holds("owner"), "deals").map((c) => c.key)).toEqual(["lead"]);
    expect(createsIn(holds("store"), "sales").some((c) => c.key === "invoice")).toBe(false);
    expect(createsIn(holds("owner"), "reports")).toEqual([]);
    expect(createsIn(holds("owner"), "accounting").map((c) => c.key)).toEqual(["journal"]);
    expect(createsIn(holds("owner"), "projects").map((c) => c.key)).toEqual(["project"]);
    expect(createsIn(holds("owner"), "tasks").map((c) => c.key)).toEqual(["task"]);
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
    const company = (await db.insert(schema.companies).values({ name: `${tag} Customer`, nameNorm: `${tag.toLowerCase()} customer` }).returning({ id: schema.companies.id }))[0].id;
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

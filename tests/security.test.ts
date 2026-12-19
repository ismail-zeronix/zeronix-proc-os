import "dotenv/config";
import { SignJWT } from "jose";
import JSZip from "jszip";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { passwordProblem } from "@/lib/auth/password-rule";
import { adminQuery, closeAdmin, createTestOrg } from "./helpers/orgs";
import { appRoleSql, TEST_APP_PASSWORD, TEST_APP_ROLE, TEST_DB } from "./helpers/roles";

let cookieValue: string | undefined;
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => (cookieValue ? { value: cookieValue } : undefined), set: () => {}, delete: () => {} }),
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", () => ({
  redirect: () => {
    throw new Error("redirect");
  },
  notFound: () => {
    throw new Error("notFound");
  },
}));
const mockOrg = vi.hoisted(() => ({ id: 0 }));
vi.mock("@/db/org-context", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/db/org-context")>();
  const org = () => real.explicitOrgId() ?? (mockOrg.id || 1);
  return { ...real, resolveOrgId: async () => org(), resolveScope: async () => ({ org: org(), readOnly: false }) };
});

describe("a new password", () => {
  it("is refused when it is short, well known, a run, or the person's email", () => {
    for (const bad of ["short1", "password", "Password1!", "password2026", "12345678", "87654321", "aaaaaaaa", "qwertyui", "Admin123", "abcdefgh"]) expect(passwordProblem(bad), bad).toBeTruthy();
    expect(passwordProblem("sara.ahmed", "sara.ahmed@example.test")).toMatch(/email/);
    for (const good of ["blue-Lorry-74", "test-only-pass", "مرحبا بالعالم الجديد", "Kx8#pQz2"]) expect(passwordProblem(good, "sara@example.test"), good).toBeNull();
  });
});

describe("a workbook made to fill the memory", () => {
  it("is refused before it is opened, and the next file still reads", async () => {
    const { readWorkbook, WorkbookTooBig } = await import("@/lib/parse/excel-read");
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet("List").addRows([["Name", "Phone"], ["Al Noor", "0501234567"]]);
    const good = Buffer.from(await wb.xlsx.writeBuffer());
    const zip = await JSZip.loadAsync(good);
    zip.file("xl/worksheets/sheet1.xml", `<worksheet><sheetData>${" ".repeat(40_000_000)}</sheetData></worksheet>`);
    const bomb = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
    expect(bomb.length).toBeLessThan(200_000);
    const [bad, fine] = await Promise.allSettled([readWorkbook(bomb), readWorkbook(good)]);
    expect(bad.status === "rejected" && bad.reason).toBeInstanceOf(WorkbookTooBig);
    expect(fine.status === "fulfilled" && fine.value.sheets[0].rows[1]).toEqual(["Al Noor", "0501234567"]);
  });
});

const live = !!process.env.DATABASE_URL && !!process.env.AUTH_SECRET;

describe.skipIf(!live)("what the app's own database user may never do", () => {
  it("cannot delete a company, make one, or change the history, even in a database copied without its rights", async () => {
    // a copy made with pg_dump --no-privileges: everyone may call every function again
    await adminQuery("GRANT EXECUTE ON FUNCTION platform_delete_org(integer) TO PUBLIC");
    for (const stmt of appRoleSql(TEST_APP_ROLE, TEST_APP_PASSWORD, TEST_DB)) await adminQuery(stmt);
    const [r] = await adminQuery<Record<string, boolean>>(
      `SELECT has_function_privilege('${TEST_APP_ROLE}', 'platform_delete_org(integer)', 'EXECUTE') AS wipe, has_table_privilege('${TEST_APP_ROLE}', 'organizations', 'INSERT') AS make, has_table_privilege('${TEST_APP_ROLE}', 'organizations', 'DELETE') AS gone,
       has_table_privilege('${TEST_APP_ROLE}', 'audit_log', 'UPDATE') AS rewrite, has_table_privilege('${TEST_APP_ROLE}', 'audit_log', 'DELETE') AS erase, has_table_privilege('${TEST_APP_ROLE}', 'audit_log', 'INSERT') AS add`,
    );
    expect(r).toEqual({ wipe: false, make: false, gone: false, rewrite: false, erase: false, add: true });
  });
});

describe.skipIf(!live)("nobody takes over a person who may do more than they may", () => {
  let db: typeof import("@/db").db;
  let schema: typeof import("@/db").schema;
  let A: typeof import("@/app/(app)/settings/people-actions");
  const tag = `zzsec${Date.now()}`;
  const ids: Record<string, number> = {};
  const as = async (who: string, role: string) => {
    cookieValue = await new SignJWT({ name: who, email: `${tag}-${who}@example.test`, role, sv: 1, org: mockOrg.id }).setProtectedHeader({ alg: "HS256" }).setSubject(String(ids[who])).setExpirationTime("1h").sign(new TextEncoder().encode(process.env.AUTH_SECRET));
  };

  beforeAll(async () => {
    ({ db, schema } = await import("@/db"));
    A = await import("@/app/(app)/settings/people-actions");
    mockOrg.id = (await createTestOrg({ name: tag }))[0].id;
    // a role copied from Sales that may also manage people
    const [hr] = await db.insert(schema.roles).values({ name: "Office", base: "sales", changes: { "people.edit": true } }).returning({ id: schema.roles.id });
    for (const [who, role, roleId] of [["owner", "owner", null], ["admin", "admin", null], ["office", "sales", hr.id], ["seller", "sales", null]] as const)
      [{ id: ids[who] }] = await db.insert(schema.users).values({ name: who, email: `${tag}-${who}@example.test`, passwordHash: `old-${who}`, role, roleId }).returning({ id: schema.users.id });
  });
  afterAll(async () => {
    await adminQuery("DELETE FROM audit_log WHERE organization_id = $1", [mockOrg.id]);
    await closeAdmin();
    await (await import("@/db")).pool.end();
  });

  const hash = async (who: string) => (await adminQuery<{ h: string }>("SELECT password_hash AS h FROM users WHERE id = $1", [ids[who]]))[0].h;

  it("the office role cannot set an admin's or the owner's password, or switch them off, but can for a salesperson", async () => {
    await as("office", "sales");
    await expect(A.changePerson(ids.admin, { password: "blue-Lorry-74" })).rejects.toThrow(/you may not/);
    await expect(A.changePerson(ids.admin, { isActive: false })).rejects.toThrow(/you may not/);
    await expect(A.changePerson(ids.owner, { password: "blue-Lorry-74" })).rejects.toThrow(/Only the owner/);
    expect([await hash("admin"), await hash("owner")]).toEqual(["old-admin", "old-owner"]);
    await A.changePerson(ids.seller, { password: "blue-Lorry-74" });
    expect(await hash("seller")).not.toBe("old-seller");
    await expect(A.changePerson(ids.seller, { password: "12345678" })).rejects.toThrow(/easy to guess/);
  });

  it("an admin can still change anyone but the owner", async () => {
    await as("admin", "admin");
    await A.changePerson(ids.office, { password: "green-Lorry-75" });
    expect(await hash("office")).not.toBe("old-office");
    await expect(A.changePerson(ids.owner, { name: "Someone" })).rejects.toThrow(/Only the owner/);
  });
});

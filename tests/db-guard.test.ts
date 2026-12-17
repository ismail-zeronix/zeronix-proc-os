import "dotenv/config";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assertSaasDatabase, claimSaasDatabase } from "@/db/guard";

const url = process.env.TEST_ADMIN_DATABASE_URL;
const OTHER = "zeronix_saas_guard_other";
const EMPTY = "zeronix_saas_guard_empty";
const onDb = (name: string) => {
  const u = new URL(url!);
  u.pathname = `/${name}`;
  return u.toString();
};

/** Another system's database must never be changed by a wrong DATABASE_URL (src/db/guard.ts). */
describe.skipIf(!url)("the database guard", () => {
  let admin: Client;
  const open = async (name: string) => {
    const c = new Client({ connectionString: onDb(name) });
    await c.connect();
    return c;
  };
  beforeAll(async () => {
    admin = await open("postgres");
    for (const d of [OTHER, EMPTY]) {
      await admin.query(`DROP DATABASE IF EXISTS ${d} WITH (FORCE)`);
      await admin.query(`CREATE DATABASE ${d}`);
    }
    const other = await open(OTHER);
    await other.query("CREATE TABLE invoices (id int)");
    await other.end();
  });
  afterAll(async () => {
    for (const d of [OTHER, EMPTY]) await admin.query(`DROP DATABASE IF EXISTS ${d} WITH (FORCE)`);
    await admin.end();
  });

  it("marks an empty database, and passes it from then on", async () => {
    const c = await open(EMPTY);
    await expect(assertSaasDatabase(c)).rejects.toThrow(/not a ZeronixOS database/);
    await claimSaasDatabase(c);
    await claimSaasDatabase(c);
    await assertSaasDatabase(c);
    await c.end();
  });

  it("refuses a database that already holds something else", async () => {
    const c = await open(OTHER);
    await expect(claimSaasDatabase(c)).rejects.toThrow(/not a ZeronixOS database/);
    await c.end();
  });

  it.each([
    ["migrate", ["scripts/migrate.ts"]],
    ["roles", ["scripts/saas-roles.ts"]],
    ["platform admin", ["scripts/platform-admin.ts", "off", "--email", "nobody@example.test"]],
  ])("stops the %s script before it changes anything", async (_, args) => {
    const env = { ...process.env, DATABASE_URL: onDb(OTHER), PLATFORM_DATABASE_URL: onDb(OTHER), ZX_APP_PASSWORD: "x".repeat(20), ZX_PLATFORM_PASSWORD: "y".repeat(20) };
    let out = "";
    try {
      execFileSync(process.execPath, [path.join("node_modules", "tsx", "dist", "cli.mjs"), ...args], { env, stdio: "pipe" });
    } catch (e) {
      out = String((e as { stderr: Buffer }).stderr);
    }
    expect(out).toMatch(/not a ZeronixOS database/);
    const c = await open(OTHER);
    const tables = await c.query("SELECT schemaname || '.' || tablename AS t FROM pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema')");
    expect(tables.rows.map((r) => r.t)).toEqual(["public.invoices"]);
    await c.end();
  });
});

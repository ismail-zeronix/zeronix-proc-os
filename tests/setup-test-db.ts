/**
 * Runs once before the test files: makes a fresh, empty `zeronix_saas_test` database on the same Postgres server and
 * migrates it. Every test file gets it as DATABASE_URL (vitest.config.mts), so tests can never touch the dev data.
 *
 * The tests then connect as zx_app, the role the app uses: not the owner, no superuser, no BYPASSRLS, so every query
 * runs under row-level security exactly as in production. Organisations are made through the owner
 * (TEST_ADMIN_DATABASE_URL, tests/helpers/orgs.ts), as the platform console does in the app. Organisation 1 is there
 * from the start, with every feature: the tests that need just one company work in it (FALLBACK_ORG_ID).
 */
import "dotenv/config";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";
import { migrateDatabase } from "../src/db/migrate";
import { projectTemplates } from "../src/lib/project-templates";
import { FEATURES } from "../src/modules";
import { appRoleSql, TEST_APP_PASSWORD, TEST_APP_ROLE, TEST_DB } from "./helpers/roles";

export default async function setup() {
  const url = process.env.TEST_ADMIN_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!url) return; // no database here: the tests that need one skip themselves
  const onDb = (name: string) => {
    const u = new URL(url);
    u.pathname = `/${name}`;
    return u.toString();
  };
  const admin = new Pool({ connectionString: onDb("postgres") });
  await admin.query(`DROP DATABASE IF EXISTS ${TEST_DB} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${TEST_DB}`);
  await admin.end();

  const pool = new Pool({ connectionString: onDb(TEST_DB) });
  await migrateDatabase(pool, fileURLToPath(new URL("../src/db/migrations", import.meta.url)));
  for (const stmt of appRoleSql(TEST_APP_ROLE, TEST_APP_PASSWORD, TEST_DB)) await pool.query(stmt);
  await pool.query("INSERT INTO organizations (name, vat_from) VALUES ('Test Trading LLC', '2018-01-01')");
  // every feature, no limits: a test that needs less makes its own company (tests/helpers/orgs.ts)
  await pool.query("INSERT INTO org_access (organization_id, package, features) VALUES (1, 'full', $1)", [FEATURES.map((f) => f.key)]);
  for (const [i, t] of projectTemplates("it").entries()) {
    await pool.query("INSERT INTO project_types (organization_id, key, label, default_sections, position) VALUES (1, $1, $2, $3, $4)", [t.key, t.label, t.sections, i + 1]);
    for (const [n, [group, title, offset, required]] of t.tasks.entries())
      await pool.query("INSERT INTO project_task_templates (organization_id, type_key, checklist_group, title, offset_days, required, position) VALUES (1, $1, $2, $3, $4, $5, $6)", [t.key, group, title, offset, required, n]);
  }
  await pool.end();
}

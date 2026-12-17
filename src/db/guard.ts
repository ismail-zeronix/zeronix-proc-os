/**
 * The database guard. A ZeronixOS database carries a mark (the table zeronixos.saas_mark, made by scripts/migrate.ts in
 * an empty database). Everything that connects checks for it first: the app, the worker, migrations, the role script, the
 * platform-admin script and the tests. So a wrong DATABASE_URL stops at once instead of changing another system's data.
 */
export interface Queryable {
  query(text: string): Promise<{ rows: Record<string, unknown>[] }>;
}

/** Read from the catalogue only, so every role can check it without rights on the mark itself. */
const STATE = `SELECT current_database() AS name,
  EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'zeronixos' AND c.relname = 'saas_mark') AS marked,
  NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind IN ('r', 'p', 'v', 'm') AND n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname NOT LIKE 'pg\\_%'
      AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_class'::regclass AND d.objid = c.oid AND d.deptype = 'e')) AS empty`;

async function state(db: Queryable): Promise<{ name: string; marked: boolean; empty: boolean }> {
  const row = (await db.query(STATE)).rows[0];
  return { name: String(row.name), marked: row.marked === true, empty: row.empty === true };
}

const refuse = (name: string) =>
  new Error(`Stopped: the database "${name}" is not a ZeronixOS database (it has no mark), so nothing was read or changed. Check DATABASE_URL.`);

/** Throws unless the database carries the mark. */
export async function assertSaasDatabase(db: Queryable): Promise<void> {
  const s = await state(db);
  if (!s.marked) throw refuse(s.name);
}

/** For migrations only: an empty database gets the mark, a marked one passes, anything else is refused. */
export async function claimSaasDatabase(db: Queryable): Promise<void> {
  const s = await state(db);
  if (s.marked) return;
  if (!s.empty) throw refuse(s.name);
  await db.query("CREATE SCHEMA zeronixos");
  await db.query("CREATE TABLE zeronixos.saas_mark (created_at timestamptz NOT NULL DEFAULT now())");
  await db.query("INSERT INTO zeronixos.saas_mark DEFAULT VALUES");
}

/**
 * Keeps companies apart inside the database. Runs after every migration (scripts/migrate.ts and the tests), so a table
 * added later is covered without anyone having to remember it:
 *
 *  1. every table with organization_id has row-level security on and forced (its policy comes from the schema);
 *  2. every link between two such tables includes the company number. schema.ts writes a plain `.references(() => x.id)`;
 *     here it becomes FOREIGN KEY (organization_id, x_id) REFERENCES x (organization_id, id), under the same name. The
 *     database itself then refuses a record of one company that points at another company's record.
 *
 * Idempotent: a second run finds nothing to change.
 */
export const HARDEN_SQL = `DO $harden$
DECLARE
  r record;
  idx text;
  act text;
BEGIN
  FOR r IN
    SELECT c.oid::regclass AS tbl
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'organization_id' AND NOT a.attisdropped
    WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT (c.relrowsecurity AND c.relforcerowsecurity)
  LOOP
    EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', r.tbl);
    EXECUTE format('ALTER TABLE %s FORCE ROW LEVEL SECURITY', r.tbl);
  END LOOP;

  FOR r IN
    SELECT k.conname, k.conrelid::regclass AS tbl, k.confrelid::regclass AS ref, cf.relname AS refname, a.attname AS col, k.confdeltype AS del
    FROM pg_constraint k
    JOIN pg_class cl ON cl.oid = k.conrelid
    JOIN pg_namespace n ON n.oid = cl.relnamespace AND n.nspname = 'public'
    JOIN pg_class cf ON cf.oid = k.confrelid
    JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = k.conkey[1]
    JOIN pg_attribute b ON b.attrelid = k.confrelid AND b.attnum = k.confkey[1] AND b.attname = 'id'
    WHERE k.contype = 'f' AND cardinality(k.conkey) = 1
      AND EXISTS (SELECT 1 FROM pg_attribute o WHERE o.attrelid = k.conrelid AND o.attname = 'organization_id' AND NOT o.attisdropped)
      AND EXISTS (SELECT 1 FROM pg_attribute o WHERE o.attrelid = k.confrelid AND o.attname = 'organization_id' AND NOT o.attisdropped)
  LOOP
    idx := r.refname || '_org_id_uq';
    IF NOT EXISTS (SELECT 1 FROM pg_class WHERE relname = idx AND relnamespace = 'public'::regnamespace) THEN
      EXECUTE format('CREATE UNIQUE INDEX %I ON %s (organization_id, id)', idx, r.ref);
    END IF;
    act := CASE r.del
      WHEN 'c' THEN 'ON DELETE CASCADE'
      WHEN 'n' THEN format('ON DELETE SET NULL (%I)', r.col)
      WHEN 'r' THEN 'ON DELETE RESTRICT'
      ELSE ''
    END;
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', r.tbl, r.conname);
    EXECUTE format('ALTER TABLE %s ADD CONSTRAINT %I FOREIGN KEY (organization_id, %I) REFERENCES %s (organization_id, id) %s', r.tbl, r.conname, r.col, r.ref, act);
  END LOOP;
END
$harden$`;

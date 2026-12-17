import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import type { Pool } from "pg";
import { claimSaasDatabase } from "./guard";
import { HARDEN_SQL } from "./harden";

/** Guard, migrations, company separation. `pool` connects as the database owner. */
export async function migrateDatabase(pool: Pool, migrationsFolder: string): Promise<void> {
  await claimSaasDatabase(pool);
  await pool.query("CREATE EXTENSION IF NOT EXISTS pg_trgm");
  await migrate(drizzle(pool), { migrationsFolder });
  await pool.query(HARDEN_SQL);
}

/**
 * Applies the migrations to a ZeronixOS database (an empty one, or one that carries our mark: src/db/guard.ts) and then
 * makes sure companies are kept apart (src/db/harden.ts). Used by `npm run db:migrate` and the Docker entrypoint.
 */
import "dotenv/config";
import { Pool } from "pg";
import { migrateDatabase } from "../src/db/migrate";

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("Set DATABASE_URL");
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    await migrateDatabase(pool, "./src/db/migrations");
    console.log("migrations applied");
  } finally {
    await pool.end();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

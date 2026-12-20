import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { getServerEnv } from "~/config/env.server";
import * as schema from "~/db/schema";

export type Database = NodePgDatabase<typeof schema>;

export interface DatabaseConnection {
  db: Database;
  pool: Pool;
}

export function createDatabase(connectionString: string): DatabaseConnection {
  const pool = new Pool({
    connectionString,
    max: 10,
    connectionTimeoutMillis: 5_000,
  });
  const db = drizzle(pool, { schema });

  return { db, pool };
}

let sharedDatabase: DatabaseConnection | null = null;

export function getDb(): Database {
  if (!sharedDatabase) {
    sharedDatabase = createDatabase(getServerEnv().DATABASE_URL);
  }
  return sharedDatabase.db;
}

export async function closeDb(): Promise<void> {
  if (!sharedDatabase) {
    return;
  }
  const { pool } = sharedDatabase;
  sharedDatabase = null;
  await pool.end();
}

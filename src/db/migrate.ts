import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { getServerEnv } from "~/config/env.server";
import { createDatabase } from "~/db/index.server";

const env = getServerEnv();
const { db, pool } = createDatabase(env.DATABASE_URL);
const migrationsFolder = fileURLToPath(new URL("../../migrations", import.meta.url));

try {
  await migrate(db, { migrationsFolder });
  console.log("Database migrations applied.");
} finally {
  await pool.end();
}

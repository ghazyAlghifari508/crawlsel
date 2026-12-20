import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, afterEach, beforeAll } from "vitest";
import { getTestDatabaseUrl } from "~/config/env.server";
import { createDatabase } from "~/db/index.server";
import { users } from "~/db/schema";
import { resetRateLimit } from "~/lib/rate-limit";

/**
 * Shared fixture for queue/document/worker integration suites. Each test file
 * gets its own database connection (Vitest isolates modules per file) and
 * cleans up the users it created.
 */
export interface QueueTestFixture {
  connection: ReturnType<typeof createDatabase>;
  owner(): Promise<string>;
}

export function createQueueTestFixture(): QueueTestFixture {
  const connection = createDatabase(getTestDatabaseUrl());
  const migrationsFolder = fileURLToPath(new URL("../../../../migrations", import.meta.url));
  const createdUsers: string[] = [];

  beforeAll(async () => {
    await migrate(connection.db, { migrationsFolder });
  });

  afterEach(async () => {
    while (createdUsers.length > 0) {
      const id = createdUsers.pop();
      if (id) {
        await resetRateLimit(connection.db, id).catch(() => undefined);
        await connection.db.delete(users).where(eq(users.id, id));
      }
    }
  });

  afterAll(async () => {
    await connection.pool.end();
  });

  return {
    connection,
    async owner(): Promise<string> {
      const id = randomUUID();
      createdUsers.push(id);
      await connection.db.insert(users).values({
        id,
        name: "Queue Test",
        email: `${id}@example.test`,
      });
      return id;
    },
  };
}

export function htmlRequest(url = "https://sample.example/", waitMs = 0) {
  return { url, mode: "html", settings: { waitMs, includeIframes: false } } as const;
}

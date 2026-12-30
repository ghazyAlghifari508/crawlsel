import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { getTestDatabaseUrl } from "~/config/env.server";
import { createDatabase } from "~/db/index.server";
import { users } from "~/db/schema";

/** Isolated accounts in the test database; `removeSeededUsers` deletes them again. */
const seededUserIds: string[] = [];

export async function seedUser(opts: {
  emailPrefix: string;
  isAdmin?: boolean;
  emailVerified?: boolean;
}) {
  const conn = createDatabase(getTestDatabaseUrl());
  const id = randomUUID();
  seededUserIds.push(id);
  const [user] = await conn.db
    .insert(users)
    .values({
      id,
      name: "Admin Suite User",
      email: `${opts.emailPrefix}-${id.slice(0, 8)}@example.test`,
      emailVerified: opts.emailVerified ?? true,
      isAdmin: opts.isAdmin ?? false,
    })
    .returning();
  await conn.pool.end();
  if (!user) throw new Error("Failed to insert test user");
  return user;
}

export async function removeSeededUsers(): Promise<void> {
  if (seededUserIds.length === 0) return;
  const conn = createDatabase(getTestDatabaseUrl());
  try {
    while (seededUserIds.length > 0) {
      const id = seededUserIds.pop();
      if (id) await conn.db.delete(users).where(eq(users.id, id));
    }
  } finally {
    await conn.pool.end();
  }
}

import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getTestDatabaseUrl } from "~/config/env.server";
import { createDatabase } from "~/db/index.server";
import { sessions, users } from "~/db/schema";

const connection = createDatabase(getTestDatabaseUrl());
const migrationsFolder = fileURLToPath(new URL("../../../migrations", import.meta.url));

beforeAll(async () => {
  await migrate(connection.db, { migrationsFolder });
});

afterAll(async () => {
  await connection.pool.end();
});

describe("PostgreSQL auth schema", () => {
  it("preserves the core Better Auth tables and adds extraction tables only", async () => {
    const result = await connection.pool.query<{ table_name: string }>(
      "select table_name from information_schema.tables where table_schema = 'public'",
    );
    const tables = result.rows.map((row) => row.table_name);

    expect(tables).toEqual(
      expect.arrayContaining([
        "users",
        "sessions",
        "accounts",
        "verifications",
        "scrapes",
        "scrape_pages",
        "scrape_images",
        "scrape_documents",
        "scrape_artifacts",
        "scrape_artifact_deletions",
        "rate_limits",
        "billing_periods",
        "credit_operations",
        "credit_ledger_entries",
        "payment_orders",
        "payment_events",
        "admin_audit_logs",
      ]),
    );
    for (const forbidden of [
      "subscriptions",
      "billing_accounts",
      "product_trials",
      "usage_metering",
      "admins",
      "api_keys",
    ]) {
      expect(tables).not.toContain(forbidden);
    }
  });

  it("creates the columns required by the installed Better Auth version", async () => {
    const result = await connection.pool.query<{ table_name: string; column_name: string }>(
      "select table_name, column_name from information_schema.columns where table_schema = 'public'",
    );

    const columnsByTable = new Map<string, string[]>();
    for (const row of result.rows) {
      const columns = columnsByTable.get(row.table_name) ?? [];
      columns.push(row.column_name);
      columnsByTable.set(row.table_name, columns);
    }

    expect(columnsByTable.get("users")).toEqual(
      expect.arrayContaining([
        "id",
        "name",
        "email",
        "email_verified",
        "image",
        "is_admin",
        "created_at",
        "updated_at",
      ]),
    );
    expect(columnsByTable.get("sessions")).toEqual(
      expect.arrayContaining([
        "id",
        "expires_at",
        "token",
        "created_at",
        "updated_at",
        "ip_address",
        "user_agent",
        "user_id",
      ]),
    );
    expect(columnsByTable.get("accounts")).toEqual(
      expect.arrayContaining([
        "id",
        "account_id",
        "provider_id",
        "user_id",
        "access_token",
        "refresh_token",
        "id_token",
        "scope",
        "password",
        "created_at",
        "updated_at",
      ]),
    );
    expect(columnsByTable.get("verifications")).toEqual(
      expect.arrayContaining([
        "id",
        "identifier",
        "value",
        "expires_at",
        "created_at",
        "updated_at",
      ]),
    );
  });

  it("cascades session rows when the owning user is deleted", async () => {
    const userId = randomUUID();
    const sessionId = randomUUID();

    await connection.db.insert(users).values({
      id: userId,
      name: "Schema Test",
      email: `${userId}@example.test`,
    });
    await connection.db.insert(sessions).values({
      id: sessionId,
      userId,
      token: `token-${sessionId}`,
      expiresAt: new Date(Date.now() + 60_000),
    });

    await connection.db.delete(users).where(eq(users.id, userId));

    const remaining = await connection.db.select().from(sessions).where(eq(sessions.id, sessionId));
    expect(remaining).toHaveLength(0);
  });
});

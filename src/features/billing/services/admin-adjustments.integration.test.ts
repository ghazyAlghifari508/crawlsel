import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { getTestDatabaseUrl } from "~/config/env.server";
import { createDatabase, type DatabaseConnection } from "~/db/index.server";
import { adminAuditLogs, creditLedgerEntries } from "~/db/schema";
import { removeSeededUsers, seedUser } from "~/features/admin/test-fixtures";
import { applyAdminCreditAdjustment } from "~/features/billing/services/admin-adjustments";
import { ensureUserBillingInitialized } from "~/features/billing/services/periods";

let conn: DatabaseConnection;

beforeAll(() => {
  conn = createDatabase(getTestDatabaseUrl());
});
afterEach(removeSeededUsers);
afterAll(async () => {
  await conn.pool.end();
});

async function seedAdjustment() {
  const admin = await seedUser({ emailPrefix: "credit-admin" });
  const member = await seedUser({ emailPrefix: "credit-member" });
  await ensureUserBillingInitialized(conn.db, member.id);
  const idempotencyKey = `adj-${randomUUID()}`;
  const adjust = (change: { delta?: number; targetUserId?: string } = {}) =>
    applyAdminCreditAdjustment({
      db: conn.db,
      env: { ADMIN_EMAILS: admin.email },
      adminUserId: admin.id,
      adminEmail: admin.email,
      targetUserId: change.targetUserId ?? member.id,
      delta: change.delta ?? 5,
      reason: "Support compensation",
      idempotencyKey,
    });
  return { member, adjust };
}

const readAdjustments = async (userId: string) => ({
  audits: await conn.db
    .select()
    .from(adminAuditLogs)
    .where(eq(adminAuditLogs.targetUserId, userId)),
  ledger: (
    await conn.db.select().from(creditLedgerEntries).where(eq(creditLedgerEntries.userId, userId))
  ).filter((entry) => entry.entryType === "admin_adjustment"),
});

describe("admin credit adjustment integrity", () => {
  it("applies once when the same request arrives several times at once", async () => {
    const { member, adjust } = await seedAdjustment();
    // Open the pool's connections first so the transactions really overlap.
    await Promise.all(Array.from({ length: 8 }, () => conn.db.execute(sql`select pg_sleep(0.05)`)));

    const results = await Promise.all([adjust(), adjust(), adjust(), adjust()]);

    expect(results.filter((result) => result.applied)).toHaveLength(1);
    expect(new Set(results.map((result) => result.auditLogId)).size).toBe(1);
    const { audits, ledger } = await readAdjustments(member.id);
    expect(audits).toHaveLength(1);
    expect(ledger).toHaveLength(1);
  });

  it("rejects an idempotency key reused for a different amount or account", async () => {
    const { member, adjust } = await seedAdjustment();
    const other = await seedUser({ emailPrefix: "credit-other" });
    await ensureUserBillingInitialized(conn.db, other.id);
    await adjust();

    await expect(adjust({ delta: 7 })).rejects.toMatchObject({ code: "INVALID_REQUEST" });
    await expect(adjust({ targetUserId: other.id })).rejects.toMatchObject({
      code: "INVALID_REQUEST",
    });

    expect((await readAdjustments(member.id)).ledger).toHaveLength(1);
    expect((await readAdjustments(other.id)).ledger).toHaveLength(0);
  });

  it("treats an unknown target account as invalid input", async () => {
    const { adjust } = await seedAdjustment();

    await expect(adjust({ targetUserId: randomUUID() })).rejects.toMatchObject({
      code: "INVALID_REQUEST",
    });
  });
});

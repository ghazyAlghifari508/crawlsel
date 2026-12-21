import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { getTestDatabaseUrl } from "~/config/env.server";
import { createDatabase } from "~/db/index.server";

const connection = createDatabase(getTestDatabaseUrl());
const migrationsDir = fileURLToPath(new URL("../../../migrations", import.meta.url));

afterAll(async () => {
  await connection.pool.end();
});

async function runMigrationSql(client: PoolClient, filename: string, schemaName: string) {
  const raw = await readFile(path.join(migrationsDir, filename), "utf8");
  const normalized = raw.replaceAll('"public".', `"${schemaName}".`);
  const statements = normalized
    .split("--> statement-breakpoint")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  for (const statement of statements) {
    await client.query(statement);
  }
}

describe("Phase 09 additive billing migration", () => {
  it("initializes existing P08 users with Free plan once and preserves existing extractions", async () => {
    const schemaName = `p09_mig_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
    const client = await connection.pool.connect();

    try {
      await client.query(`CREATE SCHEMA "${schemaName}"`);
      await client.query(`SET search_path TO "${schemaName}"`);

      await runMigrationSql(client, "0000_equal_senator_kelly.sql", schemaName);
      await runMigrationSql(client, "0001_fixed_tigra.sql", schemaName);
      await runMigrationSql(client, "0002_cool_jack_murdock.sql", schemaName);

      const userOne = randomUUID();
      const userTwo = randomUUID();
      await client.query(
        `INSERT INTO users (id, name, email, email_verified) VALUES ($1, 'User One', 'u1@example.test', true), ($2, 'User Two', 'u2@example.test', false)`,
        [userOne, userTwo],
      );

      const completedScrape = randomUUID();
      const queuedScrape = randomUUID();
      await client.query(
        `INSERT INTO scrapes (id, user_id, source_url, domain, mode, status) VALUES
          ($1, $2, 'https://done.example/', 'done.example', 'design', 'completed'),
          ($3, $4, 'https://queued.example/', 'queued.example', 'html', 'queued')`,
        [completedScrape, userOne, queuedScrape, userTwo],
      );
      await client.query(
        `INSERT INTO scrape_documents (id, scrape_id, user_id, version, design_md) VALUES ($1, $2, $3, 1, '# Design')`,
        [randomUUID(), completedScrape, userOne],
      );

      await runMigrationSql(client, "0003_brief_black_cat.sql", schemaName);

      const periods = await client.query<{
        user_id: string;
        plan: string;
        status: string;
        allocated_credits: number;
        credits_used: number;
        credits_reserved: number;
        concurrent_jobs_limit: number;
        max_pages_per_crawl: number;
      }>(
        `SELECT user_id, plan, status, allocated_credits, credits_used, credits_reserved, concurrent_jobs_limit, max_pages_per_crawl FROM billing_periods ORDER BY user_id`,
      );

      expect(periods.rows).toHaveLength(2);
      for (const row of periods.rows) {
        expect(row).toMatchObject({
          plan: "free",
          status: "active",
          allocated_credits: 50,
          credits_used: 0,
          credits_reserved: 0,
          concurrent_jobs_limit: 1,
          max_pages_per_crawl: 10,
        });
      }

      const ledger = await client.query<{
        user_id: string;
        entry_type: string;
        amount: number;
        available_delta: number;
      }>(`SELECT user_id, entry_type, amount, available_delta FROM credit_ledger_entries`);
      expect(ledger.rows).toHaveLength(2);
      for (const entry of ledger.rows) {
        expect(entry).toMatchObject({
          entry_type: "allocation",
          amount: 50,
          available_delta: 50,
        });
      }

      // Repeating the backfill inserts must remain a safe no-op without duplicates.
      const raw0003 = await readFile(path.join(migrationsDir, "0003_brief_black_cat.sql"), "utf8");
      const backfillStatements = raw0003
        .split("--> statement-breakpoint")
        .slice(-2)
        .map((part) => part.trim());
      for (const statement of backfillStatements) {
        await client.query(statement);
      }
      const afterRepeatPeriods = await client.query<{ count: number }>(
        `SELECT count(*)::int AS count FROM billing_periods`,
      );
      const afterRepeatLedger = await client.query<{ count: number }>(
        `SELECT count(*)::int AS count FROM credit_ledger_entries`,
      );
      expect(afterRepeatPeriods.rows[0]?.count).toBe(2);
      expect(afterRepeatLedger.rows[0]?.count).toBe(2);

      // Pre-existing extraction rows and documents stay accessible with zero retroactive charges.
      const scrapesAfter = await client.query<{ id: string; status: string }>(
        `SELECT id, status FROM scrapes ORDER BY id`,
      );
      expect(scrapesAfter.rows).toHaveLength(2);
      const opsAfter = await client.query<{ count: number }>(
        `SELECT count(*)::int AS count FROM credit_operations`,
      );
      expect(opsAfter.rows[0]?.count).toBe(0);
    } finally {
      await client.query(`SET search_path TO public`).catch(() => undefined);
      await client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`).catch(() => undefined);
      client.release();
    }
  });
});

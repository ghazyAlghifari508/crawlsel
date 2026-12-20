import { and, eq, sql } from "drizzle-orm";
import type { Database } from "~/db/index.server";
import { rateLimits } from "~/db/schema";
import { RATE_LIMIT_WINDOW_MS, RATE_LIMITS } from "~/lib/constants";

export type RateLimitAction = "api_call";

function getRateLimitWindowStart(date: Date, windowSizeMs: number = RATE_LIMIT_WINDOW_MS): Date {
  return new Date(Math.floor(date.getTime() / windowSizeMs) * windowSizeMs);
}

type RateLimitExecutor = Pick<Database, "insert">;

export async function checkRateLimit(
  db: RateLimitExecutor,
  userId: string,
  action: RateLimitAction = "api_call",
  now: Date = new Date(),
): Promise<{ allowed: boolean; remaining: number }> {
  const limit = RATE_LIMITS.general;
  const windowStart = getRateLimitWindowStart(now);
  try {
    const [row] = await db
      .insert(rateLimits)
      .values({
        id: crypto.randomUUID(),
        userId,
        action,
        windowStart,
        count: 1,
      })
      .onConflictDoUpdate({
        target: [rateLimits.userId, rateLimits.action, rateLimits.windowStart],
        set: { count: sql`${rateLimits.count} + 1` },
        setWhere: sql`${rateLimits.count} < ${limit}`,
      })
      .returning({ count: rateLimits.count });
    const used = row?.count ?? limit;
    return { allowed: Boolean(row), remaining: Math.max(0, limit - used) };
  } catch {
    // Fail closed: a database failure must never let requests bypass the limit.
    return { allowed: false, remaining: 0 };
  }
}

export async function resetRateLimit(
  db: Database,
  userId: string,
  action: RateLimitAction = "api_call",
  now: Date = new Date(),
): Promise<void> {
  const windowStart = getRateLimitWindowStart(now);
  await db
    .delete(rateLimits)
    .where(
      and(
        eq(rateLimits.userId, userId),
        eq(rateLimits.action, action),
        eq(rateLimits.windowStart, windowStart),
      ),
    );
}

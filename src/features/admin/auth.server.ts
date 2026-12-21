import { getRequestHeaders } from "@tanstack/react-start/server";
import { eq } from "drizzle-orm";
import { getServerEnv, type ServerEnv } from "~/config/env.server";
import { type Database, getDb } from "~/db/index.server";
import { users } from "~/db/schema";
import { getSession } from "~/features/auth/session.server";
import type { SessionIdentity } from "~/features/auth/types";
import { AuthenticationError, ForbiddenError } from "~/lib/errors";

export function parseAdminEmails(raw: string): Set<string> {
  return new Set(
    raw
      .split(",")
      .map((entry) => entry.trim().toLowerCase())
      .filter((entry) => entry.length > 0 && entry.includes("@")),
  );
}

/**
 * Authorizes admin privileges solely from verified database `isAdmin` or
 * email-verified entries listed in server `ADMIN_EMAILS`. Never auto-promotes
 * first-registered users and never trusts client flags or unverified emails.
 */
export async function isAdminIdentity(
  db: Database,
  userId: string,
  env: Pick<ServerEnv, "ADMIN_EMAILS">,
): Promise<boolean> {
  const [user] = await db
    .select({
      id: users.id,
      email: users.email,
      emailVerified: users.emailVerified,
      isAdmin: users.isAdmin,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (!user) return false;
  if (user.isAdmin) return true;
  if (!user.emailVerified) return false;

  const allowlist = parseAdminEmails(env.ADMIN_EMAILS);
  return allowlist.has(user.email.trim().toLowerCase());
}

export async function requireAdminUser(
  db: Database,
  session: SessionIdentity,
  env: Pick<ServerEnv, "ADMIN_EMAILS">,
): Promise<SessionIdentity> {
  const allowed = await isAdminIdentity(db, session.id, env);
  if (!allowed) {
    throw new ForbiddenError("Administrator access is required for this area.");
  }
  return session;
}

export async function requireRequestAdmin(): Promise<SessionIdentity> {
  const session = await getSession(getRequestHeaders());
  if (!session) {
    throw new AuthenticationError();
  }
  return requireAdminUser(getDb(), session, getServerEnv());
}

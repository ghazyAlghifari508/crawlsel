import { eq } from "drizzle-orm";
import { getServerEnv, type ServerEnv } from "~/config/env.server";
import { type Database, getDb } from "~/db/index.server";
import { users } from "~/db/schema";
import { requireRequestUser } from "~/features/auth/request.server";
import type { SessionIdentity } from "~/features/auth/types";
import { ForbiddenError } from "~/lib/errors";
import { createLogger } from "~/lib/logger";

type AdminEnv = Pick<ServerEnv, "ADMIN_EMAILS">;

const logger = createLogger({ bindings: { area: "admin" } });

/** Exact addresses from server-only `ADMIN_EMAILS`; anything else matches nobody. */
function parseAdminEmails(raw: string): ReadonlySet<string> {
  return new Set(
    raw
      .split(",")
      .map((entry) => entry.trim().toLowerCase())
      .filter((entry) => entry.includes("@")),
  );
}

/**
 * The one administrator rule: a verified address listed exactly in
 * `ADMIN_EMAILS`. An empty or missing list matches nobody.
 */
export function adminAllowlistMatcher(
  env: AdminEnv,
): (identity: { email: string; emailVerified: boolean }) => boolean {
  const allowlist = parseAdminEmails(env.ADMIN_EMAILS);
  return (identity) => identity.emailVerified && allowlist.has(identity.email.trim().toLowerCase());
}

/** Judges the stored account, never claims carried by the session or client. */
export async function isAdminIdentity(
  db: Database,
  userId: string,
  env: AdminEnv,
): Promise<boolean> {
  const [user] = await db
    .select({ email: users.email, emailVerified: users.emailVerified })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  return user ? adminAllowlistMatcher(env)(user) : false;
}

export async function requireAdminUser(
  db: Database,
  session: SessionIdentity,
  env: AdminEnv,
): Promise<SessionIdentity> {
  const allowed = await isAdminIdentity(db, session.id, env);
  if (!allowed) {
    logger.warn("admin.access_denied", { userId: session.id });
    throw new ForbiddenError("Administrator access is required for this area.");
  }
  return session;
}

export async function requireRequestAdmin(): Promise<SessionIdentity> {
  const session = await requireRequestUser();
  return requireAdminUser(getDb(), session, getServerEnv());
}

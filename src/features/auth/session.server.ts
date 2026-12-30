import { and, eq } from "drizzle-orm";
import type { Database } from "~/db/index.server";
import { accounts, users } from "~/db/schema/auth";
import type { AccountSummary, SessionIdentity } from "~/features/auth/types";
import { getAuth } from "~/lib/auth.server";
import { sanitizeGoogleAvatarUrl } from "~/lib/avatar";
import { AuthenticationError } from "~/lib/errors";

export type SessionLookup = (headers: Headers) => Promise<SessionIdentity | null>;

// Request-scoped promise cache keyed on the incoming Headers instance so
// root beforeLoad, route loaders, and request guards share one Better Auth
// session lookup per request without leaking state across requests.
const perRequestSessions = new WeakMap<Headers, Promise<SessionIdentity | null>>();

const defaultSessionLookup: SessionLookup = async (headers) => {
  const result = await getAuth().api.getSession({ headers });
  if (!result?.user?.id || !result.user.email) {
    return null;
  }
  return {
    id: result.user.id,
    email: result.user.email,
  };
};

export function resolveSessionCached(
  headers: Headers,
  lookup: SessionLookup = defaultSessionLookup,
): Promise<SessionIdentity | null> {
  const hit = perRequestSessions.get(headers);
  if (hit) {
    return hit;
  }
  const pending = lookup(headers);
  perRequestSessions.set(headers, pending);
  return pending;
}

export function getSession(headers: Headers): Promise<SessionIdentity | null> {
  return resolveSessionCached(headers);
}

export async function requireUser(headers: Headers): Promise<SessionIdentity> {
  const session = await getSession(headers);
  if (!session) {
    throw new AuthenticationError();
  }
  return session;
}

/**
 * Narrowly scoped account query that avoids expanding the global session
 * projection and never reads or returns OAuth tokens.
 */
export async function readAccountSummary(
  db: Database,
  userId: string,
): Promise<AccountSummary | null> {
  const [userRow] = await db
    .select({
      name: users.name,
      image: users.image,
      email: users.email,
      emailVerified: users.emailVerified,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (!userRow) {
    return null;
  }

  const [googleAccount] = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(and(eq(accounts.userId, userId), eq(accounts.providerId, "google")))
    .limit(1);

  return {
    name: userRow.name,
    image: sanitizeGoogleAvatarUrl(userRow.image),
    email: userRow.email,
    emailVerified: userRow.emailVerified,
    provider: googleAccount ? "google" : null,
    createdAt: userRow.createdAt.toISOString(),
  };
}

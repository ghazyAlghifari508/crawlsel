import { getRequestHeaders } from "@tanstack/react-start/server";
import { getSession, requireUser } from "~/features/auth/session.server";
import type { SessionIdentity } from "~/features/auth/types";

/**
 * Request-scoped Better Auth session lookup for server functions and API
 * handlers. Keeps `session.server.ts` pure of TanStack Start server imports so
 * unit and integration tests can pass explicit `Headers`.
 */
export function getRequestSession(): Promise<SessionIdentity | null> {
  return getSession(getRequestHeaders());
}

/**
 * Resolves the caller from the verified Better Auth session of the current
 * request. Endpoints never accept an owner id from the client.
 */
export function requireRequestUser(): Promise<SessionIdentity> {
  return requireUser(getRequestHeaders());
}

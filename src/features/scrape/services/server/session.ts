import { getRequestHeaders } from "@tanstack/react-start/server";
import { requireUser } from "~/features/auth/session.server";
import type { SessionIdentity } from "~/features/auth/types";

/**
 * Resolves the caller from the verified server-side session of the current
 * request. Routes never accept an owner id from the client.
 */
export function requireRequestUser(): Promise<SessionIdentity> {
  return requireUser(getRequestHeaders());
}

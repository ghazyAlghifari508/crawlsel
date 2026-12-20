import type { SessionIdentity } from "~/features/auth/types";
import { getAuth } from "~/lib/auth.server";
import { AuthenticationError } from "~/lib/errors";

export async function getSession(headers: Headers): Promise<SessionIdentity | null> {
  const result = await getAuth().api.getSession({ headers });
  if (!result) {
    return null;
  }
  return {
    id: result.user.id,
    email: result.user.email,
  };
}

export async function requireUser(headers: Headers): Promise<SessionIdentity> {
  const session = await getSession(headers);
  if (!session) {
    throw new AuthenticationError();
  }
  return session;
}

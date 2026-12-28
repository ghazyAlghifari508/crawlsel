import { createServerFn } from "@tanstack/react-start";
import type { AccountSummary, AuthProviderStatus, SessionIdentity } from "~/features/auth/types";

/**
 * Client-safe server functions imported by routes (`__root.tsx`, `/sign-in`,
 * `/account`). Server-only modules (`auth.server`, `db`, `env.server`,
 * `@tanstack/react-start/server`) must stay dynamically imported inside
 * handlers so the client bundle never pulls database or auth secrets/drivers.
 */

export type AccountLoadResult =
  { kind: "ready"; account: AccountSummary } | { kind: "unauthenticated" };

export const getAuthSession = createServerFn({ method: "GET" }).handler(
  async (): Promise<SessionIdentity | null> => {
    const { getRequestSession } = await import("~/features/auth/request.server");
    return getRequestSession();
  },
);

export const getAuthProviderStatus = createServerFn({ method: "GET" }).handler(
  async (): Promise<AuthProviderStatus> => {
    const { getServerEnv } = await import("~/config/env.server");
    const { isGoogleAuthEnabled } = await import("~/lib/auth.server");
    return {
      googleEnabled: isGoogleAuthEnabled(getServerEnv()),
    };
  },
);

export const loadAccountSummary = createServerFn({ method: "GET" }).handler(
  async (): Promise<AccountLoadResult> => {
    const { getDb } = await import("~/db/index.server");
    const { getRequestSession } = await import("~/features/auth/request.server");
    const { readAccountSummary } = await import("~/features/auth/session.server");
    const session = await getRequestSession();
    if (!session) {
      return { kind: "unauthenticated" };
    }
    const account = await readAccountSummary(getDb(), session.id);
    if (!account) {
      return { kind: "unauthenticated" };
    }
    return { kind: "ready", account };
  },
);

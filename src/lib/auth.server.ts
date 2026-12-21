import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { type Auth, type BetterAuthOptions, betterAuth } from "better-auth";
import { tanstackStartCookies } from "better-auth/tanstack-start";
import { getServerEnv, type ServerEnv } from "~/config/env.server";
import { type Database, getDb } from "~/db/index.server";
import { accounts, sessions, users, verifications } from "~/db/schema/auth";
import { ensureUserBillingInitialized } from "~/features/billing/services/periods";

export function isGoogleAuthEnabled(
  env: Pick<ServerEnv, "GOOGLE_CLIENT_ID" | "GOOGLE_CLIENT_SECRET">,
): boolean {
  return env.GOOGLE_CLIENT_ID.length > 0 && env.GOOGLE_CLIENT_SECRET.length > 0;
}

export function createAuthOptions(env: ServerEnv, db: Database): BetterAuthOptions {
  const google = isGoogleAuthEnabled(env)
    ? {
        clientId: env.GOOGLE_CLIENT_ID,
        clientSecret: env.GOOGLE_CLIENT_SECRET,
      }
    : undefined;

  return {
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: {
        user: users,
        session: sessions,
        account: accounts,
        verification: verifications,
      },
    }),
    databaseHooks: {
      user: {
        create: {
          after: async (user) => {
            await ensureUserBillingInitialized(db, user.id);
          },
        },
      },
    },
    user: {
      additionalFields: {
        isAdmin: {
          type: "boolean",
          required: false,
          input: false,
          defaultValue: false,
        },
      },
    },
    emailAndPassword: {
      enabled: false,
    },
    ...(google ? { socialProviders: { google } } : {}),
    trustedOrigins: [env.BETTER_AUTH_URL],
    onAPIError: {
      errorURL: `${env.BETTER_AUTH_URL}/sign-in`,
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
    },
    advanced: {
      disableOriginCheck: false,
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: "lax",
        secure: env.BETTER_AUTH_URL.startsWith("https://"),
        path: "/",
      },
    },
    plugins: [tanstackStartCookies()],
  };
}

export function createAuth(env: ServerEnv, db: Database): Auth {
  return betterAuth(createAuthOptions(env, db));
}

let cachedAuth: Auth | null = null;

export function getAuth(): Auth {
  if (!cachedAuth) {
    cachedAuth = createAuth(getServerEnv(), getDb());
  }
  return cachedAuth;
}

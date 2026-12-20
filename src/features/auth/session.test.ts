import { afterAll, describe, expect, it } from "vitest";
import { getServerEnv, getTestDatabaseUrl } from "~/config/env.server";
import { closeDb, createDatabase } from "~/db/index.server";
import { getSession, requireUser } from "~/features/auth/session.server";
import { createAuth, createAuthOptions } from "~/lib/auth.server";
import { AuthenticationError } from "~/lib/errors";

afterAll(async () => {
  await closeDb();
});

describe("Better Auth foundation", () => {
  it("disables Google OAuth when credentials are absent", async () => {
    const env = getServerEnv();
    const connection = createDatabase(getTestDatabaseUrl());

    try {
      const options = createAuthOptions(env, connection.db);
      expect(options.socialProviders).toBeUndefined();
      expect(options.trustedOrigins).toEqual([env.BETTER_AUTH_URL]);
      expect(options.session?.expiresIn).toBe(60 * 60 * 24 * 7);
      expect(options.session?.updateAge).toBe(60 * 60 * 24);
      expect(options.advanced?.defaultCookieAttributes).toMatchObject({
        httpOnly: true,
        sameSite: "lax",
        secure: env.BETTER_AUTH_URL.startsWith("https://"),
        path: "/",
      });
      expect(options.plugins).toHaveLength(1);
    } finally {
      await connection.pool.end();
    }
  });

  it("configures Google OAuth only when both credentials are valid", async () => {
    const env = getServerEnv();
    const connection = createDatabase(getTestDatabaseUrl());

    try {
      const options = createAuthOptions(
        {
          ...env,
          GOOGLE_CLIENT_ID: "google-client-id",
          GOOGLE_CLIENT_SECRET: "google-client-secret",
          BETTER_AUTH_URL: "https://crawlsel.example",
        },
        connection.db,
      );

      expect(options.socialProviders?.google).toEqual({
        clientId: "google-client-id",
        clientSecret: "google-client-secret",
      });
      expect(options.trustedOrigins).toEqual(["https://crawlsel.example"]);
      expect(options.advanced?.defaultCookieAttributes?.secure).toBe(true);
    } finally {
      await connection.pool.end();
    }
  });

  it("returns a null session for signed-out requests", async () => {
    const env = getServerEnv();
    const connection = createDatabase(getTestDatabaseUrl());

    try {
      const auth = createAuth(env, connection.db);
      const session = await auth.api.getSession({ headers: new Headers() });
      expect(session).toBeNull();

      const invalidSession = await auth.api.getSession({
        headers: new Headers({ cookie: "better-auth.session_token=invalid-token" }),
      });
      expect(invalidSession).toBeNull();
    } finally {
      await connection.pool.end();
    }

    await expect(getSession(new Headers())).resolves.toBeNull();
    await expect(requireUser(new Headers())).rejects.toBeInstanceOf(AuthenticationError);
  });
});

import { afterAll, describe, expect, it } from "vitest";
import { getServerEnv, getTestDatabaseUrl } from "~/config/env.server";
import { closeDb, createDatabase } from "~/db/index.server";
import { getSession, requireUser, resolveSessionCached } from "~/features/auth/session.server";
import { createAuth, createAuthOptions, isGoogleAuthEnabled } from "~/lib/auth.server";
import { AuthenticationError } from "~/lib/errors";

afterAll(async () => {
  await closeDb();
});

describe("Better Auth foundation", () => {
  it("disables Google OAuth when credentials are absent", async () => {
    const env = getServerEnv();
    const connection = createDatabase(getTestDatabaseUrl());

    try {
      const noGoogleEnv = { ...env, GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "" };
      expect(isGoogleAuthEnabled(noGoogleEnv)).toBe(false);
      const options = createAuthOptions(noGoogleEnv, connection.db);
      expect(options.socialProviders).toBeUndefined();
      expect(options.emailAndPassword).toEqual({ enabled: false });
      expect(options.trustedOrigins).toEqual([noGoogleEnv.BETTER_AUTH_URL]);
      expect(options.onAPIError).toEqual({ errorURL: `${noGoogleEnv.BETTER_AUTH_URL}/sign-in` });
      expect(options.session?.expiresIn).toBe(60 * 60 * 24 * 7);
      expect(options.session?.updateAge).toBe(60 * 60 * 24);
      expect(options.advanced?.defaultCookieAttributes).toMatchObject({
        httpOnly: true,
        sameSite: "lax",
        secure: noGoogleEnv.BETTER_AUTH_URL.startsWith("https://"),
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
      const googleEnv = {
        ...env,
        GOOGLE_CLIENT_ID: "google-client-id",
        GOOGLE_CLIENT_SECRET: "google-client-secret",
        BETTER_AUTH_URL: "https://crawlsel.example",
      };
      expect(isGoogleAuthEnabled(googleEnv)).toBe(true);
      const options = createAuthOptions(googleEnv, connection.db);

      expect(options.socialProviders?.google).toEqual({
        clientId: "google-client-id",
        clientSecret: "google-client-secret",
      });
      expect(options.trustedOrigins).toEqual(["https://crawlsel.example"]);
      expect(options.onAPIError).toEqual({ errorURL: "https://crawlsel.example/sign-in" });
      expect(options.advanced?.defaultCookieAttributes?.secure).toBe(true);
    } finally {
      await connection.pool.end();
    }
  });

  it("returns a null session for signed-out requests and caches lookups per request Headers", async () => {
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

    let lookupCount = 0;
    const requestHeaders = new Headers();
    const lookup = async () => {
      lookupCount += 1;
      return { id: "user-1", email: "user@example.test" };
    };
    const [first, second] = await Promise.all([
      resolveSessionCached(requestHeaders, lookup),
      resolveSessionCached(requestHeaders, lookup),
    ]);
    expect(lookupCount).toBe(1);
    expect(first).toEqual({ id: "user-1", email: "user@example.test" });
    expect(second).toEqual(first);

    await resolveSessionCached(new Headers(), lookup);
    expect(lookupCount).toBe(2);
  });
});

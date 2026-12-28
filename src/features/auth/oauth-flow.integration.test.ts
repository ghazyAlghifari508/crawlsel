import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { getServerEnv, getTestDatabaseUrl } from "~/config/env.server";
import { closeDb, createDatabase } from "~/db/index.server";
import { accounts, billingPeriods, creditLedgerEntries, sessions, users } from "~/db/schema";
import { readAccountSummary } from "~/features/auth/session.server";
import { createAuth } from "~/lib/auth.server";

const createdUserIds: string[] = [];

afterEach(async () => {
  if (createdUserIds.length === 0) return;
  const connection = createDatabase(getTestDatabaseUrl());
  try {
    while (createdUserIds.length > 0) {
      const id = createdUserIds.pop();
      if (id) {
        await connection.db.delete(users).where(eq(users.id, id));
      }
    }
  } finally {
    await connection.pool.end();
  }
});

afterAll(async () => {
  await closeDb();
});

function extractCookiePair(setCookie: string | null): string {
  if (!setCookie) throw new Error("Expected Set-Cookie header");
  const pair = setCookie.split(";")[0]?.trim();
  if (!pair) throw new Error("Expected cookie pair");
  return pair;
}

function mergeCookies(headers: Headers): string {
  const getSetCookie = (headers as Headers & { getSetCookie?: () => string[] }).getSetCookie;
  const rawList = typeof getSetCookie === "function" ? getSetCookie.call(headers) : [];
  if (rawList.length > 0) {
    return rawList.map((entry) => extractCookiePair(entry)).join("; ");
  }
  const single = headers.get("set-cookie");
  return single ? extractCookiePair(single) : "";
}

describe("Google OAuth lifecycle and session revocation", () => {
  it("handles Google OAuth sign-in, callback exchange double, expired/revoked sessions, and sign-out", async () => {
    const env = getServerEnv();
    const connection = createDatabase(getTestDatabaseUrl());
    const authEnv = {
      ...env,
      GOOGLE_CLIENT_ID: "test-google-client-id",
      GOOGLE_CLIENT_SECRET: "test-google-client-secret",
    };
    const auth = createAuth(authEnv, connection.db);
    const originalFetch = globalThis.fetch;
    const sub = `google-sub-${randomUUID()}`;
    const email = `oauth-${randomUUID().slice(0, 8)}@example.test`;

    try {
      const unsafeInit = await auth.handler(
        new Request(`${authEnv.BETTER_AUTH_URL}/api/auth/sign-in/social`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: authEnv.BETTER_AUTH_URL,
          },
          body: JSON.stringify({
            provider: "google",
            callbackURL: "https://evil.example/phish",
          }),
        }),
      );
      expect(unsafeInit.status).toBe(403);

      const initResponse = await auth.handler(
        new Request(`${authEnv.BETTER_AUTH_URL}/api/auth/sign-in/social`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: authEnv.BETTER_AUTH_URL,
          },
          body: JSON.stringify({
            provider: "google",
            callbackURL: "/scrape?mode=html",
            errorCallbackURL: "/sign-in?next=%2Fscrape%3Fmode%3Dhtml",
          }),
        }),
      );
      expect(initResponse.status).toBe(200);
      const initPayload = (await initResponse.json()) as { url: string; redirect: boolean };
      expect(initPayload.redirect).toBe(true);
      const authUrl = new URL(initPayload.url);
      expect(authUrl.origin).toBe("https://accounts.google.com");
      expect(authUrl.searchParams.get("redirect_uri")).toBe(
        `${authEnv.BETTER_AUTH_URL}/api/auth/callback/google`,
      );
      const state = authUrl.searchParams.get("state") ?? "";
      expect(state.length).toBeGreaterThan(0);

      const deniedResponse = await auth.handler(
        new Request(
          `${authEnv.BETTER_AUTH_URL}/api/auth/callback/google?error=access_denied&state=${encodeURIComponent(state)}`,
          { headers: { cookie: mergeCookies(initResponse.headers) } },
        ),
      );
      expect(deniedResponse.status).toBe(302);
      const deniedLocation = deniedResponse.headers.get("location") ?? "";
      expect(deniedLocation).toContain("/sign-in?next=%2Fscrape%3Fmode%3Dhtml");
      expect(deniedLocation).toContain("error=access_denied");

      const missingState = await auth.handler(
        new Request(`${authEnv.BETTER_AUTH_URL}/api/auth/callback/google`),
      );
      expect(missingState.status).toBe(302);
      expect(missingState.headers.get("location")).toBe(
        `${authEnv.BETTER_AUTH_URL}/sign-in?error=state_not_found`,
      );

      // Controlled test double for Google token/userinfo endpoints (NOT a live Google login).
      const mockIdPayload = Buffer.from(
        JSON.stringify({ sub, email, email_verified: true, name: "OAuth Test User" }),
      ).toString("base64url");
      const mockIdToken = `eyJhbGciOiJub25lIn0.${mockIdPayload}.`;

      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url =
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (url.startsWith("https://oauth2.googleapis.com/token")) {
          return Response.json({
            access_token: "mock-google-access-token",
            token_type: "Bearer",
            expires_in: 3600,
            scope: "openid email profile",
            id_token: mockIdToken,
          });
        }
        if (url.includes("googleapis.com/oauth2") && url.includes("userinfo")) {
          return Response.json({ sub, email, email_verified: true, name: "OAuth Test User" });
        }
        return originalFetch(input, init);
      }) as typeof fetch;

      const startOAuth = async (callbackURL: string) => {
        const initRes = await auth.handler(
          new Request(`${authEnv.BETTER_AUTH_URL}/api/auth/sign-in/social`, {
            method: "POST",
            headers: {
              "content-type": "application/json",
              origin: authEnv.BETTER_AUTH_URL,
            },
            body: JSON.stringify({ provider: "google", callbackURL, errorCallbackURL: "/sign-in" }),
          }),
        );
        const targetState =
          new URL(((await initRes.json()) as { url: string }).url).searchParams.get("state") ?? "";
        return auth.handler(
          new Request(
            `${authEnv.BETTER_AUTH_URL}/api/auth/callback/google?code=auth-code&state=${encodeURIComponent(targetState)}`,
            { headers: { cookie: mergeCookies(initRes.headers) } },
          ),
        );
      };

      const intentCallbackUrl = "/scrape?mode=html&url=https%3A%2F%2Fexample.com%2F";
      const callback1 = await startOAuth(intentCallbackUrl);
      expect(callback1.status).toBe(302);
      expect(callback1.headers.get("location")).toBe(intentCallbackUrl);
      const sessionCookie1 = mergeCookies(callback1.headers);
      expect(sessionCookie1).toContain("better-auth.session_token=");

      const resolved1 = await auth.api.getSession({
        headers: new Headers({ cookie: sessionCookie1 }),
      });
      expect(resolved1?.user.email).toBe(email);
      if (!resolved1?.user.id) throw new Error("Expected created user id");
      createdUserIds.push(resolved1.user.id);

      const account = await readAccountSummary(connection.db, resolved1.user.id);
      expect(account).toMatchObject({ email, emailVerified: true, provider: "google" });
      expect(JSON.stringify(account)).not.toContain("mock-google-access-token");

      const initialPeriods = await connection.db
        .select()
        .from(billingPeriods)
        .where(eq(billingPeriods.userId, resolved1.user.id));
      expect(initialPeriods).toHaveLength(1);
      expect(initialPeriods[0]?.plan).toBe("free");
      expect(initialPeriods[0]?.allocatedCredits).toBe(50);

      const callback2 = await startOAuth("/account");
      expect(callback2.status).toBe(302);
      expect(callback2.headers.get("location")).toBe("/account");
      const sessionCookie2 = mergeCookies(callback2.headers);
      const resolved2 = await auth.api.getSession({
        headers: new Headers({ cookie: sessionCookie2 }),
      });
      expect(resolved2?.user.id).toBe(resolved1.user.id);
      expect(await connection.db.select().from(users).where(eq(users.email, email))).toHaveLength(
        1,
      );
      expect(
        await connection.db.select().from(accounts).where(eq(accounts.userId, resolved1.user.id)),
      ).toHaveLength(1);
      expect(
        await connection.db
          .select()
          .from(creditLedgerEntries)
          .where(eq(creditLedgerEntries.userId, resolved1.user.id)),
      ).toHaveLength(1);

      await connection.db
        .update(sessions)
        .set({ expiresAt: new Date(Date.now() - 60_000) })
        .where(eq(sessions.id, resolved1.session.id));
      await expect(
        auth.api.getSession({ headers: new Headers({ cookie: sessionCookie1 }) }),
      ).resolves.toBeNull();

      if (!resolved2) throw new Error("Expected returning user session");
      await connection.db.delete(sessions).where(eq(sessions.id, resolved2.session.id));
      await expect(
        auth.api.getSession({ headers: new Headers({ cookie: sessionCookie2 }) }),
      ).resolves.toBeNull();

      const callback3 = await startOAuth("/scrape");
      const sessionCookie3 = mergeCookies(callback3.headers);
      expect(
        await auth.api.getSession({ headers: new Headers({ cookie: sessionCookie3 }) }),
      ).not.toBeNull();

      const signOutRes = await auth.handler(
        new Request(`${authEnv.BETTER_AUTH_URL}/api/auth/sign-out`, {
          method: "POST",
          headers: { cookie: sessionCookie3, origin: authEnv.BETTER_AUTH_URL },
        }),
      );
      expect(signOutRes.status).toBe(200);
      await expect(
        auth.api.getSession({ headers: new Headers({ cookie: sessionCookie3 }) }),
      ).resolves.toBeNull();
      await expect(readAccountSummary(connection.db, randomUUID())).resolves.toBeNull();
    } finally {
      globalThis.fetch = originalFetch;
      await connection.pool.end();
    }
  });
});

import { createHmac, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { getServerEnv, getTestDatabaseUrl } from "~/config/env.server";
import { createDatabase, type DatabaseConnection } from "~/db/index.server";
import { sessions, users } from "~/db/schema";
import { isAdminIdentity, requireAdminUser } from "~/features/admin/auth.server";
import { listAdminUsers } from "~/features/admin/services/queries";
import { removeSeededUsers, seedUser } from "~/features/admin/test-fixtures";
import { createAuth } from "~/lib/auth.server";

let conn: DatabaseConnection;

beforeAll(() => {
  conn = createDatabase(getTestDatabaseUrl());
});
afterEach(removeSeededUsers);
afterAll(async () => {
  await conn.pool.end();
});

describe("admin identity boundary", () => {
  it("grants nothing from the retired users.is_admin column", async () => {
    const flagged = await seedUser({ emailPrefix: "flagged", isAdmin: true });
    const flaggedUnverified = await seedUser({
      emailPrefix: "flagged-unverified",
      isAdmin: true,
      emailVerified: false,
    });
    const env = { ADMIN_EMAILS: "owner@example.test" };

    await expect(isAdminIdentity(conn.db, flagged.id, env)).resolves.toBe(false);
    await expect(isAdminIdentity(conn.db, flaggedUnverified.id, env)).resolves.toBe(false);
    await expect(
      requireAdminUser(conn.db, { id: flagged.id, email: flagged.email }, env),
    ).rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });
  });

  it("fails closed when the allowlist is empty or names no exact address", async () => {
    const user = await seedUser({ emailPrefix: "closed" });
    const local = user.email.split("@")[0] ?? "";
    const allowlists = [
      "",
      "   ",
      ",,,",
      "@",
      "@example.test",
      "*@example.test",
      "example.test",
      local,
      user.email.slice(1),
      `x${user.email}`,
      `${user.email};other@example.test`,
    ];

    for (const ADMIN_EMAILS of allowlists) {
      await expect(isAdminIdentity(conn.db, user.id, { ADMIN_EMAILS })).resolves.toBe(false);
    }
  });

  it("matches one of several entries after trimming and case folding", async () => {
    const user = await seedUser({ emailPrefix: "normalized" });
    const env = { ADMIN_EMAILS: ` first@example.test ,  ${user.email.toUpperCase()}  ,` };

    await expect(isAdminIdentity(conn.db, user.id, env)).resolves.toBe(true);
  });

  it("requires a verified email and a stored account", async () => {
    const unverified = await seedUser({ emailPrefix: "unverified", emailVerified: false });
    const env = { ADMIN_EMAILS: unverified.email };

    await expect(isAdminIdentity(conn.db, unverified.id, env)).resolves.toBe(false);
    await expect(isAdminIdentity(conn.db, "deleted-account", env)).resolves.toBe(false);
  });

  it("stops granting once the address leaves the allowlist", async () => {
    const user = await seedUser({ emailPrefix: "removed", isAdmin: true });

    await expect(isAdminIdentity(conn.db, user.id, { ADMIN_EMAILS: user.email })).resolves.toBe(
      true,
    );
    await expect(
      isAdminIdentity(conn.db, user.id, { ADMIN_EMAILS: "someone-else@example.test" }),
    ).resolves.toBe(false);
  });

  it("labels administrators in the user list from the same allowlist", async () => {
    const admin = await seedUser({ emailPrefix: "label-admin" });
    const flagged = await seedUser({ emailPrefix: "label-flagged", isAdmin: true });
    const env = { ADMIN_EMAILS: admin.email };

    const listed = await listAdminUsers(conn.db, env, { search: "label-" });
    const label = new Map(listed.items.map((item) => [item.id, item.isAdmin]));

    expect(label.get(admin.id)).toBe(true);
    expect(label.get(flagged.id)).toBe(false);
  });

  it("cannot be self-granted by changing identity fields through the auth API", async () => {
    const user = await seedUser({ emailPrefix: "self-grant", emailVerified: false });
    const env = getServerEnv();
    const auth = createAuth(env, conn.db);
    const { authCookies, secret } = await auth.$context;
    const token = randomUUID();
    await conn.db.insert(sessions).values({
      id: randomUUID(),
      token,
      userId: user.id,
      expiresAt: new Date(Date.now() + 3_600_000),
    });
    const signature = createHmac("sha256", secret).update(token).digest("base64");
    const updateUser = (body: Record<string, unknown>) =>
      auth.handler(
        new Request(`${env.BETTER_AUTH_URL}/api/auth/update-user`, {
          method: "POST",
          headers: {
            cookie: `${authCookies.sessionToken.name}=${encodeURIComponent(`${token}.${signature}`)}`,
            origin: env.BETTER_AUTH_URL,
            "content-type": "application/json",
          },
          body: JSON.stringify(body),
        }),
      );

    await updateUser({ name: "Renamed", emailVerified: true, isAdmin: true });
    const emailChange = await updateUser({ email: "owner@example.test" });

    const [stored] = await conn.db.select().from(users).where(eq(users.id, user.id));
    expect(emailChange.status).toBe(400);
    // The rename proves the request was authenticated and processed.
    expect(stored).toMatchObject({
      name: "Renamed",
      email: user.email,
      emailVerified: false,
      isAdmin: false,
    });
  });
});

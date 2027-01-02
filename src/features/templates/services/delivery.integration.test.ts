import { createHmac, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getServerEnv } from "~/config/env.server";
import {
  billingPeriods,
  creditOperations,
  scrapes,
  sessions,
  templateArtifacts,
} from "~/db/schema";
import { resolveTemplateViewer, type TemplateViewer } from "~/features/templates/services/access";
import {
  handleCatalogRequest,
  handleDetailRequest,
  handleDownloadRequest,
} from "~/features/templates/services/http";
import {
  DEV_DESIGN_MD,
  DEV_HTML_SOURCE,
  DEV_HTML_ZIP,
} from "~/features/templates/tests/template-fixtures";
import {
  createTemplateHarness,
  getRequest,
  type TemplateHarness,
} from "~/features/templates/tests/template-harness";
import { createAuth } from "~/lib/auth.server";
import { handleTemplatePreviewRequest } from "./html-preview-http";
import { changeTemplateStatus } from "./lifecycle";
import { PUBLICATION_VALIDATORS } from "./publication";

let harness: TemplateHarness;

beforeAll(async () => {
  harness = await createTemplateHarness();
});

afterAll(async () => {
  await harness.dispose();
});

async function activeArtifact(templateId: string, kind: string) {
  const rows = await harness.db
    .select()
    .from(templateArtifacts)
    .where(eq(templateArtifacts.templateId, templateId));
  const row = rows.find((item) => item.kind === kind && item.status === "active");
  if (!row) throw new Error(`No active ${kind}`);
  return row;
}

describe("authenticated detail", () => {
  it("answers every guest request the same way", async () => {
    const live = await harness.published("design_md");
    const draft = await harness.complete("design_md");

    for (const slug of [live.slug, draft.slug, "does-not-exist"]) {
      const response = await handleDetailRequest(slug, harness.viewAs(harness.guest));
      expect(response.status).toBe(401);
      await expect(response.json()).resolves.toEqual({
        error: "Sign in to continue.",
        code: "UNAUTHENTICATED",
      });
    }
  });

  it("gives a member the published source and hides unpublished templates", async () => {
    const live = await harness.published("design_md", { description: "Longer text." });
    const draft = await harness.complete("design_md");

    const response = await handleDetailRequest(live.slug, harness.viewAs(harness.member));
    const text = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(text).not.toMatch(/storageKey|createdBy|redistributionNote|sourceScrapeId/);
    expect(JSON.parse(text)).toMatchObject({
      type: "design_md",
      status: "published",
      description: "Longer text.",
      license: { id: "LicenseRef-Test-Fixture", redistribution: "permitted" },
      source: { content: DEV_DESIGN_MD, fileName: `${live.slug}-DESIGN.md` },
      designData: { schemaVersion: 1 },
    });
    for (const slug of [draft.slug, "does-not-exist"]) {
      expect((await handleDetailRequest(slug, harness.viewAs(harness.member))).status).toBe(404);
    }
    expect((await handleDetailRequest(draft.slug, harness.viewAs(harness.admin))).status).toBe(200);
  });

  it("describes an HTML template without linking its preview document", async () => {
    const live = await harness.published("html", { tags: ["related-html"] });
    const sibling = await harness.published("html", { tags: ["related-html"] });
    const preview = await activeArtifact(live.id, "html_preview");

    const response = await handleDetailRequest(live.slug, harness.viewAs(harness.member));
    const text = await response.text();
    const detail = JSON.parse(text);

    expect(detail).toMatchObject({
      type: "html",
      source: { content: DEV_HTML_SOURCE, fileName: `${live.slug}.html` },
      package: null,
      assets: [],
      previewAvailable: true,
    });
    expect(text).not.toContain(preview.id);
    const related = detail.related.map((item: { id: string }) => item.id);
    expect(related).toContain(sibling.id);
    expect(related).not.toContain(live.id);
    expect(related.length).toBeLessThanOrEqual(4);
  });
});

describe("artifact downloads", () => {
  it("delivers a published source unchanged as a non-renderable attachment", async () => {
    const live = await harness.published("design_md");
    const source = await activeArtifact(live.id, "design_md");

    const response = await handleDownloadRequest(
      live.slug,
      source.id,
      getRequest("/download"),
      harness.viewAs(harness.member),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toBe(
      `attachment; filename="${live.slug}-DESIGN.md"`,
    );
    expect(response.headers.get("content-security-policy")).toBe("sandbox; default-src 'none'");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    await expect(response.text()).resolves.toBe(DEV_DESIGN_MD);
  });

  it("cannot be bypassed with guest, draft, foreign or internal artifact ids", async () => {
    const live = await harness.published("design_md");
    const other = await harness.published("html");
    const draft = await harness.complete("design_md");
    const liveSource = await activeArtifact(live.id, "design_md");
    const attempts: Array<[TemplateViewer, string, string, number]> = [
      [harness.guest, live.slug, liveSource.id, 401],
      [harness.member, draft.slug, (await activeArtifact(draft.id, "design_md")).id, 404],
      [harness.member, live.slug, (await activeArtifact(other.id, "html_source")).id, 404],
      [harness.member, live.slug, (await activeArtifact(draft.id, "design_md")).id, 404],
      [harness.member, live.slug, randomUUID(), 404],
      [harness.admin, live.slug, (await activeArtifact(live.id, "design_data")).id, 404],
      [harness.admin, other.slug, (await activeArtifact(other.id, "html_preview")).id, 404],
    ];

    for (const [viewer, slug, artifactId, status] of attempts) {
      const response = await handleDownloadRequest(
        slug,
        artifactId,
        getRequest("/download"),
        harness.viewAs(viewer),
      );
      expect(response.status, `${slug} ${artifactId}`).toBe(status);
    }
  });

  it("stops serving superseded versions and unpublished templates", async () => {
    const live = await harness.published("design_md");
    const first = await activeArtifact(live.id, "design_md");
    await harness.unpublish(live.id);
    const download = (viewer: TemplateViewer, id: string) =>
      handleDownloadRequest(live.slug, id, getRequest("/download"), harness.viewAs(viewer));

    expect((await download(harness.member, first.id)).status).toBe(404);
    await harness.upload(
      live.id,
      "design_md",
      "text/markdown",
      new TextEncoder().encode("# Revised fixture\n"),
    );
    expect((await download(harness.admin, first.id)).status).toBe(404);
  });

  it("reports a missing object as a controlled error", async () => {
    const live = await harness.published("design_md");
    const source = await activeArtifact(live.id, "design_md");
    await harness.store.delete(source.storageKey);

    const response = await handleDownloadRequest(
      live.slug,
      source.id,
      getRequest("/download"),
      harness.viewAs(harness.member),
    );

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({
      error: "The template file could not be read.",
      code: "STORAGE_FAILED",
    });
  });
});

describe("sessions and credits", () => {
  it("opens a template only with a live, correctly signed session", async () => {
    const live = await harness.published("design_md");
    const env = getServerEnv();
    const auth = createAuth(env, harness.db);
    const { authCookies, secret } = await auth.$context;
    const cookieFor = (token: string, signingSecret = secret) => {
      const signature = createHmac("sha256", signingSecret).update(token).digest("base64");
      return `${authCookies.sessionToken.name}=${encodeURIComponent(`${token}.${signature}`)}`;
    };
    const signIn = async (expiresAt: Date) => {
      const token = randomUUID();
      await harness.db
        .insert(sessions)
        .values({ id: randomUUID(), token, userId: harness.memberUser.id, expiresAt });
      return token;
    };
    const statusWith = async (cookie: string) => {
      const response = await handleDetailRequest(live.slug, {
        ...harness.deps,
        resolveViewer: async () => {
          const result = await auth.api.getSession({ headers: new Headers({ cookie }) });
          const session = result ? { id: result.user.id, email: result.user.email } : null;
          return resolveTemplateViewer(harness.db, session, env);
        },
      });
      return response.status;
    };
    const valid = await signIn(new Date(Date.now() + 3_600_000));
    const expired = await signIn(new Date(Date.now() - 60_000));

    await expect(statusWith(cookieFor(valid))).resolves.toBe(200);
    await expect(statusWith(cookieFor(expired))).resolves.toBe(401);
    await expect(statusWith(cookieFor(valid, "wrong-secret"))).resolves.toBe(401);
    await expect(statusWith(cookieFor(randomUUID()))).resolves.toBe(401);
  });

  it("creates no extraction, credit operation or billing period", async () => {
    const live = await harness.published("design_md");
    const source = await activeArtifact(live.id, "design_md");
    await handleCatalogRequest(getRequest("/api/templates"), harness.db);
    await handleDetailRequest(live.slug, harness.viewAs(harness.member));
    await handleDownloadRequest(
      live.slug,
      source.id,
      getRequest("/download"),
      harness.viewAs(harness.member),
    );

    for (const table of [scrapes, creditOperations, billingPeriods]) {
      await expect(
        harness.db.select().from(table).where(eq(table.userId, harness.memberUser.id)),
      ).resolves.toEqual([]);
    }
  });
});

describe("HTML preview delivery", () => {
  it("publishes original HTML with the real validator and protects preview and standalone resources", async () => {
    const draft = await harness.complete("html");
    const source = await activeArtifact(draft.id, "html_source");
    const archive = await harness.upload(draft.id, "html_package", "application/zip", DEV_HTML_ZIP);
    const original = await handleDownloadRequest(
      draft.slug,
      source.id,
      getRequest("/download"),
      harness.viewAs(harness.admin),
    );
    expect(await original.text()).toBe(DEV_HTML_SOURCE);
    const preview = (viewer: TemplateViewer, standalone = false) =>
      handleTemplatePreviewRequest(
        draft.slug,
        getRequest(standalone ? "/preview?standalone=1" : "/preview"),
        harness.viewAs(viewer),
      );
    expect((await preview(harness.guest)).status).toBe(401);
    expect((await preview(harness.guest, true)).status).toBe(401);
    expect((await preview(harness.member)).status).toBe(404);
    expect((await preview(harness.admin)).status).toBe(200);
    await changeTemplateStatus(
      { ...harness.deps, validators: PUBLICATION_VALIDATORS },
      harness.admin,
      draft.id,
      { action: "publish" },
    );
    const zip = await handleDownloadRequest(
      draft.slug,
      archive.id,
      getRequest("/download"),
      harness.viewAs(harness.member),
    );
    expect(zip.headers.get("content-disposition")).toContain(".zip");
    expect(new Uint8Array(await zip.arrayBuffer())).toEqual(DEV_HTML_ZIP);
    const response = await preview(harness.member);
    expect(response.headers.get("content-type")).toContain("text/plain");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.text()).toContain("Paper Lantern");
    const standalone = await preview(harness.member, true);
    expect(standalone.status).toBe(200);
    expect(standalone.headers.get("content-type")).toContain("text/html");
    expect(await standalone.text()).toContain('sandbox=""');
    await harness.store.delete((await activeArtifact(draft.id, "html_preview")).storageKey);
    expect((await preview(harness.member)).status).toBe(500);
    const downloaded = await handleDownloadRequest(
      draft.slug,
      source.id,
      getRequest("/download"),
      harness.viewAs(harness.member),
    );
    expect(await downloaded.text()).toBe(DEV_HTML_SOURCE);
    await harness.unpublish(draft.id);
    expect((await preview(harness.member, true)).status).toBe(404);
  });
});

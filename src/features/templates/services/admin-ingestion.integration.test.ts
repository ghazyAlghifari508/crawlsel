import { randomUUID } from "node:crypto";
import { deflateRawSync, crc32 as zlibCrc32 } from "node:zlib";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { billingPeriods, creditOperations, scrapes, templateArtifacts } from "~/db/schema";
import { listTemplatesForAdmin, updateTemplate } from "~/features/templates/services/admin";
import {
  handleAdminDesignReviewRequest,
  handleAdminGetRequest,
  handleAdminHtmlEntryRequest,
  handleAdminListRequest,
  handleAdminRemoveArtifactRequest,
  handleAdminUploadRequest,
} from "~/features/templates/services/admin-http";
import { getTemplateForAdmin } from "~/features/templates/services/admin-workspace";
import { isTemplateOwnedStorageKey } from "~/features/templates/services/artifacts";
import { listCatalog } from "~/features/templates/services/catalog";
import { getTemplateDetail } from "~/features/templates/services/detail";
import { handleTemplatePreviewRequest } from "~/features/templates/services/html-preview-http";
import {
  ingestTemplateResource,
  removeTemplateArtifact,
} from "~/features/templates/services/ingestion";
import { changeTemplateStatus } from "~/features/templates/services/lifecycle";
import { PUBLICATION_VALIDATORS } from "~/features/templates/services/publication";
import {
  DEV_DESIGN_MD,
  DEV_HTML_SOURCE,
  DEV_THUMBNAIL_PNG,
} from "~/features/templates/tests/template-fixtures";
import {
  createTemplateHarness,
  type TemplateHarness,
} from "~/features/templates/tests/template-harness";

let harness: TemplateHarness;

beforeAll(async () => {
  harness = await createTemplateHarness();
});

afterAll(async () => {
  await harness.dispose();
});

const utf8 = (s: string) => new TextEncoder().encode(s);

function buildZip(entries: Array<{ name: string; body: Uint8Array }>): Uint8Array {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, "utf8");
    const raw = Buffer.from(entry.body);
    const compressed = deflateRawSync(raw);
    const crc = zlibCrc32(raw) >>> 0;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    locals.push(local, nameBuf, compressed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE((0o100644 << 16) >>> 0, 38);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuf);
    offset += local.length + nameBuf.length + compressed.length;
  }
  const cdBuf = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cdBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, cdBuf, end]));
}

describe("TPL-06 admin ingestion, search, concurrency, and lifecycle", () => {
  it("enforces admin auth across all new management HTTP endpoints", async () => {
    const draft = await harness.draft("html");
    const jsonPost = (body: unknown) =>
      new Request("http://localhost:3000/api/admin/templates", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });

    for (const [viewer, status] of [
      [harness.guest, 401],
      [harness.member, 403],
    ] as const) {
      const deps = harness.viewAs(viewer);
      const responses = await Promise.all([
        handleAdminGetRequest(draft.id, deps),
        handleAdminRemoveArtifactRequest(draft.id, jsonPost({ kind: "thumbnail" }), deps),
        handleAdminDesignReviewRequest(draft.id, jsonPost({ action: "reprocess" }), deps),
        handleAdminHtmlEntryRequest(draft.id, jsonPost({ entryPath: "index.html" }), deps),
      ]);
      expect(responses.map((r) => r.status)).toEqual([status, status, status, status]);
    }
  });

  it("filters admin templates server-side by search, category, type, and status", async () => {
    const token = randomUUID().slice(0, 8);
    const alpha = await harness.draft("design_md", {
      name: `Alpha %_ ${token}`,
      slug: `alpha-${token}`,
      category: "editorial",
    });
    const beta = await harness.draft("html", {
      name: `Beta ${token}`,
      slug: `beta-slug-${token}`,
      category: "portfolio",
    });

    const byName = await listTemplatesForAdmin(harness.db, harness.admin, {
      search: `%_ ${token}`,
      page: 1,
      pageSize: 10,
    });
    expect(byName.items.map((i) => i.id)).toEqual([alpha.id]);
    expect(byName.hasAny).toBe(true);

    const bySlug = await listTemplatesForAdmin(harness.db, harness.admin, {
      search: `beta-slug-${token}`,
      type: "html",
      category: "portfolio",
      status: "draft",
      page: 1,
      pageSize: 10,
    });
    expect(bySlug.items.map((i) => i.id)).toEqual([beta.id]);

    const res = await handleAdminListRequest(
      new Request(`http://localhost:3000/?search=${encodeURIComponent(token)}&pageSize=1`),
      harness.viewAs(harness.admin),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.total).toBe(2);
    expect(body.pageCount).toBe(2);
    expect(body.items).toHaveLength(1);
  });

  it("rejects stale expectedUpdatedAt writes (optimistic concurrency)", async () => {
    const draft = await harness.draft("design_md");
    const staleTimestamp = new Date(draft.updatedAt.getTime() - 60_000).toISOString();

    await expect(
      updateTemplate(harness.db, harness.admin, draft.id, {
        name: "Stale edit",
        expectedUpdatedAt: staleTimestamp,
      }),
    ).rejects.toMatchObject({ code: "INVALID_STATE" });
  });

  it("ingests self-contained HTML, ZIP archive with entry switch, publishes, and unpublishes cleanly", async () => {
    const realDeps = { ...harness.deps, validators: PUBLICATION_VALIDATORS };
    const draft = await harness.draft("html", {
      name: `Archive Site ${randomUUID().slice(0, 6)}`,
      category: "agency",
    });

    const homeHtml = `<!doctype html><html><head><link rel="stylesheet" href="site.css"></head><body><h1>Home Page</h1></body></html>`;
    const altHtml = `<!doctype html><html><head><link rel="stylesheet" href="site.css"></head><body><h1>Alt Page</h1></body></html>`;
    const zip = buildZip([
      { name: "bundle/index.html", body: utf8(homeHtml) },
      { name: "bundle/alt.html", body: utf8(altHtml) },
      { name: "bundle/site.css", body: utf8("body { color: #111111; }") },
    ]);

    const uploadedZip = await handleAdminUploadRequest(
      draft.id,
      new Request("http://localhost:3000/api/admin/templates?kind=html_package", {
        method: "POST",
        headers: { "content-type": "application/zip" },
        body: new Uint8Array(zip),
      }),
      { ...realDeps, resolveViewer: async () => harness.admin },
    );
    expect(uploadedZip.status).toBe(201);

    await ingestTemplateResource(realDeps, harness.admin, draft.id, {
      kind: "thumbnail",
      contentType: "image/png",
      body: DEV_THUMBNAIL_PNG,
    });

    const editorBefore = await getTemplateForAdmin(realDeps, harness.admin, draft.id);
    expect(editorBefore.archiveInfo?.entryCandidates).toEqual(["index.html", "alt.html"]);
    expect(editorBefore.archiveInfo?.activeEntry).toBe("index.html");
    expect(editorBefore.publicationIssues).toEqual([]);

    const switchRes = await handleAdminHtmlEntryRequest(
      draft.id,
      new Request("http://localhost:3000/api/admin/templates", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ entryPath: "alt.html" }),
      }),
      { ...realDeps, resolveViewer: async () => harness.admin },
    );
    expect(switchRes.status).toBe(200);

    const previewDraft = await handleTemplatePreviewRequest(
      draft.slug,
      new Request("http://localhost:3000/api/templates/preview"),
      { ...realDeps, resolveViewer: async () => harness.admin },
    );
    expect(previewDraft.status).toBe(200);
    expect(await previewDraft.text()).toContain("Alt Page");

    // Draft preview must stay hidden from regular members.
    const memberDraftPreview = await handleTemplatePreviewRequest(
      draft.slug,
      new Request("http://localhost:3000/api/templates/preview"),
      { ...realDeps, resolveViewer: async () => harness.member },
    );
    expect(memberDraftPreview.status).toBe(404);

    // Publish with real HTML validator.
    const pub = await changeTemplateStatus(realDeps, harness.admin, draft.id, {
      action: "publish",
    });
    expect(pub.status).toBe("published");

    const catalogAfterPub = await listCatalog(harness.db, {
      type: "html",
      category: "agency",
      page: 1,
      pageSize: 48,
    });
    expect(catalogAfterPub.items.some((i) => i.id === draft.id)).toBe(true);

    // Unpublish removes catalog visibility and member access immediately.
    await changeTemplateStatus(realDeps, harness.admin, draft.id, { action: "unpublish" });
    const catalogAfterUnpub = await listCatalog(harness.db, {
      type: "html",
      category: "agency",
      page: 1,
      pageSize: 48,
    });
    expect(catalogAfterUnpub.items.some((i) => i.id === draft.id)).toBe(false);
    await expect(getTemplateDetail(realDeps, harness.member, draft.slug)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    // Removing html_package retires derived source, preview, and assets together.
    await removeTemplateArtifact(realDeps, harness.admin, draft.id, { kind: "html_package" });
    const allRows = await harness.db
      .select({ kind: templateArtifacts.kind, status: templateArtifacts.status })
      .from(templateArtifacts)
      .where(eq(templateArtifacts.templateId, draft.id));
    expect(
      allRows
        .filter((r) => ["html_package", "html_source", "html_preview", "asset"].includes(r.kind))
        .every((r) => r.status === "superseded"),
    ).toBe(true);
    const editorAfterRemove = await getTemplateForAdmin(realDeps, harness.admin, draft.id);
    expect(editorAfterRemove.template.artifacts.map((a) => a.kind)).toEqual(["thumbnail"]);
  });

  it("ingests DESIGN.md, saves review overrides without mutating source, and consumes zero credits", async () => {
    const realDeps = { ...harness.deps, validators: PUBLICATION_VALIDATORS };
    const draft = await harness.draft("design_md", {
      name: `Design Review ${randomUUID().slice(0, 6)}`,
      category: "saas",
    });

    await ingestTemplateResource(realDeps, harness.admin, draft.id, {
      kind: "design_md",
      contentType: "text/markdown",
      body: utf8(DEV_DESIGN_MD),
    });
    await ingestTemplateResource(realDeps, harness.admin, draft.id, {
      kind: "thumbnail",
      contentType: "image/png",
      body: DEV_THUMBNAIL_PNG,
    });

    const before = await getTemplateForAdmin(realDeps, harness.admin, draft.id);
    expect(before.publicationIssues).toEqual([]);
    const originalSource = before.template.artifacts.find((a) => a.kind === "design_md");

    const colorId = "color-paper";
    const reviewRes = await handleAdminDesignReviewRequest(
      draft.id,
      new Request("http://localhost:3000/api/admin/templates", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "save",
          overrides: {
            colorOverrides: [
              { targetId: colorId, displayName: "Warm Paper Canvas", status: "active" },
            ],
          },
        }),
      }),
      { ...realDeps, resolveViewer: async () => harness.admin },
    );
    expect(reviewRes.status).toBe(200);

    const detail = await getTemplateDetail(realDeps, harness.admin, draft.slug);
    expect(detail.source?.content).toBe(DEV_DESIGN_MD);
    const afterSource = (
      await getTemplateForAdmin(realDeps, harness.admin, draft.id)
    ).template.artifacts.find((a) => a.kind === "design_md");
    expect(afterSource?.sha256).toBe(originalSource?.sha256);

    // Check storage ownership guard rejects foreign keys.
    expect(isTemplateOwnedStorageKey(draft.id, `templates/${draft.id}/thumbnail/v1-x.png`)).toBe(
      true,
    );
    expect(isTemplateOwnedStorageKey(draft.id, "user-1/scrape-1/html/x.html")).toBe(false);

    // Removing design_md retires design_data too.
    await removeTemplateArtifact(realDeps, harness.admin, draft.id, { kind: "design_md" });
    const afterRemove = await getTemplateForAdmin(realDeps, harness.admin, draft.id);
    expect(afterRemove.template.artifacts.map((a) => a.kind)).toEqual(["thumbnail"]);

    // Manual template management creates zero scrapes, credit ops, or billing periods.
    await expect(
      harness.db.select().from(scrapes).where(eq(scrapes.userId, harness.adminUser.id)),
    ).resolves.toEqual([]);
    await expect(
      harness.db
        .select()
        .from(creditOperations)
        .where(eq(creditOperations.userId, harness.adminUser.id)),
    ).resolves.toEqual([]);
    await expect(
      harness.db
        .select()
        .from(billingPeriods)
        .where(eq(billingPeriods.userId, harness.adminUser.id)),
    ).resolves.toEqual([]);

    // Confirm self-contained HTML ingestion also prepares html_preview.
    const htmlDraft = await harness.draft("html");
    const ingestedHtml = await ingestTemplateResource(realDeps, harness.admin, htmlDraft.id, {
      kind: "html_source",
      contentType: "text/html",
      body: utf8(DEV_HTML_SOURCE),
    });
    expect(ingestedHtml.kind).toBe("html_source");
    if (ingestedHtml.kind === "html_source") {
      expect(ingestedHtml.sourceArtifact.sha256).toBe(ingestedHtml.previewArtifact.sha256);
    }
  });
});

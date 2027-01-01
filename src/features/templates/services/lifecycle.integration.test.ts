import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  adminAuditLogs,
  scrapeArtifacts,
  scrapes,
  templateArtifacts,
  templates,
} from "~/db/schema";
import {
  createTemplateDraft,
  listTemplatesForAdmin,
  updateTemplate,
} from "~/features/templates/services/admin";
import { storeTemplateArtifact } from "~/features/templates/services/artifacts";
import { changeTemplateStatus } from "~/features/templates/services/lifecycle";
import { PUBLICATION_VALIDATORS } from "~/features/templates/services/publication";
import { DEV_THUMBNAIL_PNG } from "~/features/templates/tests/template-fixtures";
import {
  createTemplateHarness,
  type TemplateHarness,
} from "~/features/templates/tests/template-harness";
import { AuthenticationError, ForbiddenError } from "~/lib/errors";
import type { ArtifactStore } from "~/lib/storage/artifact-store";

let harness: TemplateHarness;

beforeAll(async () => {
  harness = await createTemplateHarness();
});

afterAll(async () => {
  await harness.dispose();
});

const failsWith = (code: string) => expect.objectContaining({ code });

async function statusOf(templateId: string) {
  const [row] = await harness.db.select().from(templates).where(eq(templates.id, templateId));
  return row;
}

async function artifactRows(templateId: string) {
  return harness.db
    .select()
    .from(templateArtifacts)
    .where(eq(templateArtifacts.templateId, templateId));
}

/** The real filesystem store with one operation failing. */
function failing(operation: "put" | "get"): ArtifactStore {
  const fail = async (): Promise<never> => {
    throw new Error("storage offline");
  };
  return {
    name: "fs",
    put: operation === "put" ? fail : (input) => harness.store.put(input),
    get: operation === "get" ? fail : (key, signal) => harness.store.get(key, signal),
    delete: (key) => harness.store.delete(key),
    list: (prefix, limit) => harness.store.list(prefix, limit),
  };
}

describe("template administration authorization", () => {
  it("refuses every management operation without an administrator", async () => {
    const template = await harness.draft("design_md");
    const upload = {
      kind: "thumbnail",
      contentType: "image/png",
      body: DEV_THUMBNAIL_PNG,
    } as const;

    for (const [viewer, error] of [
      [harness.guest, AuthenticationError],
      [harness.member, ForbiddenError],
    ] as const) {
      const attempts = [
        createTemplateDraft(harness.db, viewer, {
          type: "html",
          slug: `x-${randomUUID()}`,
          name: "x",
        }),
        updateTemplate(harness.db, viewer, template.id, { name: "Taken over" }),
        listTemplatesForAdmin(harness.db, viewer, { page: 1, pageSize: 20 }),
        storeTemplateArtifact(harness.deps, viewer, template.id, upload),
        changeTemplateStatus(harness.deps, viewer, template.id, { action: "delete" }),
      ];
      await Promise.all(attempts.map((attempt) => expect(attempt).rejects.toBeInstanceOf(error)));
    }

    expect(await statusOf(template.id)).toMatchObject({
      name: "Development fixture",
      deletedAt: null,
    });
    expect(await artifactRows(template.id)).toEqual([]);
  });
});

describe("drafts", () => {
  it("creates an unpublished draft with the acting administrator recorded", async () => {
    const created = await harness.draft("html", { tags: ["dev"] });

    expect(created).toMatchObject({
      status: "draft",
      publishedAt: null,
      createdBy: harness.adminUser.id,
      updatedBy: harness.adminUser.id,
      tags: ["dev"],
      artifacts: [],
    });
  });

  it("keeps slugs unique on create and on update", async () => {
    const first = await harness.draft("html");
    const second = await harness.draft("html");

    await expect(harness.draft("html", { slug: first.slug })).rejects.toEqual(
      failsWith("SLUG_TAKEN"),
    );
    await expect(
      updateTemplate(harness.db, harness.admin, second.id, { slug: first.slug }),
    ).rejects.toEqual(failsWith("SLUG_TAKEN"));
  });

  it("records only a completed extraction owned by the administrator, without touching it", async () => {
    const insert = async (userId: string, status: "completed" | "queued") => {
      const id = randomUUID();
      await harness.db.insert(scrapes).values({
        id,
        userId,
        sourceUrl: "https://sample.example/",
        domain: "sample.example",
        mode: "html",
        request: {
          url: "https://sample.example/",
          mode: "html",
          settings: { waitMs: 0, includeIframes: false },
        },
        status,
      });
      return id;
    };
    const own = await insert(harness.adminUser.id, "completed");
    const unfinished = await insert(harness.adminUser.id, "queued");
    const foreign = await insert(harness.memberUser.id, "completed");

    for (const sourceScrapeId of [unfinished, foreign, "missing"]) {
      await expect(harness.draft("html", { sourceScrapeId })).rejects.toEqual(
        failsWith("INVALID_REQUEST"),
      );
    }
    const created = await harness.draft("html", { sourceScrapeId: own });

    expect(created).toMatchObject({ sourceScrapeId: own, status: "draft", artifacts: [] });
    await expect(
      harness.db.select().from(scrapes).where(eq(scrapes.userId, harness.adminUser.id)),
    ).resolves.toHaveLength(2);
    await expect(
      harness.db.select().from(scrapeArtifacts).where(eq(scrapeArtifacts.scrapeId, own)),
    ).resolves.toEqual([]);
  });
});

describe("artifact storage", () => {
  it("stores under a template-scoped key and supersedes the previous version", async () => {
    const template = await harness.draft("design_md");

    const first = await harness.upload(template.id, "thumbnail", "image/png", DEV_THUMBNAIL_PNG);
    const second = await harness.upload(template.id, "thumbnail", "image/png", DEV_THUMBNAIL_PNG);

    expect([first.version, second.version]).toEqual([1, 2]);
    expect(second).not.toHaveProperty("storageKey");
    const rows = await artifactRows(template.id);
    expect(rows.map((row) => row.status).sort()).toEqual(["active", "superseded"]);
    for (const row of rows) {
      expect(row.storageKey).toBe(
        `templates/${template.id}/thumbnail/v${row.version}-${row.id}.png`,
      );
      await expect(harness.store.get(row.storageKey)).resolves.not.toBeNull();
    }
  });

  it("writes nothing for a rejected upload or an unknown template", async () => {
    const template = await harness.draft("design_md");

    await expect(
      harness.upload(template.id, "html_source", "text/html", new TextEncoder().encode("<p>x</p>")),
    ).rejects.toEqual(failsWith("ARTIFACT_INVALID"));
    await expect(
      harness.upload(randomUUID(), "thumbnail", "image/png", DEV_THUMBNAIL_PNG),
    ).rejects.toEqual(failsWith("NOT_FOUND"));
    await expect(artifactRows(template.id)).resolves.toEqual([]);
  });

  it("keeps the previous version when storage fails", async () => {
    const template = await harness.draft("design_md");
    await harness.upload(template.id, "thumbnail", "image/png", DEV_THUMBNAIL_PNG);

    await expect(
      storeTemplateArtifact(
        { ...harness.deps, store: failing("put") },
        harness.admin,
        template.id,
        { kind: "thumbnail", contentType: "image/png", body: DEV_THUMBNAIL_PNG },
      ),
    ).rejects.toEqual(failsWith("STORAGE_FAILED"));

    const rows = await artifactRows(template.id);
    expect(rows.map((row) => `${row.version}:${row.status}`).sort()).toEqual([
      "1:active",
      "2:failed",
    ]);
  });
});

describe("publication", () => {
  it("fails closed for incomplete templates and missing validators", async () => {
    const empty = await harness.draft("html");
    await expect(
      changeTemplateStatus(harness.deps, harness.admin, empty.id, { action: "publish" }),
    ).rejects.toMatchObject({
      code: "PUBLICATION_BLOCKED",
      issues: [
        { code: "MISSING_HTML_SOURCE" },
        { code: "MISSING_HTML_PREVIEW" },
        { code: "MISSING_THUMBNAIL" },
      ],
    });

    const complete = await harness.complete("design_md");
    await expect(
      changeTemplateStatus(
        { ...harness.deps, validators: PUBLICATION_VALIDATORS },
        harness.admin,
        complete.id,
        { action: "publish" },
      ),
    ).rejects.toMatchObject({ issues: [{ code: "DESIGN_DATA_UNPARSED" }] });

    await expect(
      changeTemplateStatus({ ...harness.deps, validators: {} }, harness.admin, complete.id, {
        action: "publish",
      }),
    ).rejects.toMatchObject({ issues: [{ code: "VALIDATOR_UNAVAILABLE" }] });

    await expect(
      changeTemplateStatus({ ...harness.deps, store: failing("get") }, harness.admin, complete.id, {
        action: "publish",
      }),
    ).rejects.toMatchObject({ issues: [{ code: "ARTIFACT_UNREADABLE" }] });

    for (const id of [empty.id, complete.id]) {
      expect(await statusOf(id)).toMatchObject({ status: "draft", publishedAt: null });
    }
  });

  it("verifies optional files too, so no published download is broken", async () => {
    const template = await harness.complete("html");
    const asset = await harness.upload(
      template.id,
      "asset",
      "text/css",
      new TextEncoder().encode("body{margin:0}"),
      "assets/site.css",
    );
    const rows = await artifactRows(template.id);
    await harness.store.delete(rows.find((row) => row.id === asset.id)?.storageKey ?? "");

    await expect(
      changeTemplateStatus(harness.deps, harness.admin, template.id, { action: "publish" }),
    ).rejects.toMatchObject({ issues: [{ code: "ARTIFACT_UNREADABLE" }] });
    expect(await statusOf(template.id)).toMatchObject({ status: "draft" });
  });

  it("publishes, freezes, unpublishes and soft deletes through explicit steps", async () => {
    const template = await harness.complete("html");
    const change = (action: "publish" | "unpublish" | "delete") =>
      changeTemplateStatus(harness.deps, harness.admin, template.id, { action });

    await expect(change("unpublish")).rejects.toEqual(failsWith("INVALID_STATE"));
    const published = await change("publish");
    expect(published).toMatchObject({ status: "published" });
    expect(published.publishedAt).toBeInstanceOf(Date);

    await expect(change("delete")).rejects.toMatchObject({
      message: "A published template cannot be deleted.",
    });
    for (const frozen of [
      () => change("publish"),
      () => updateTemplate(harness.db, harness.admin, template.id, { name: "Edited live" }),
      () => harness.upload(template.id, "thumbnail", "image/png", DEV_THUMBNAIL_PNG),
    ]) {
      await expect(frozen()).rejects.toEqual(failsWith("INVALID_STATE"));
    }

    await expect(change("unpublish")).resolves.toMatchObject({
      status: "unpublished",
      publishedAt: null,
    });
    await expect(
      updateTemplate(harness.db, harness.admin, template.id, { slug: `new-${randomUUID()}` }),
    ).rejects.toEqual(failsWith("INVALID_STATE"));
    await expect(change("publish")).resolves.toMatchObject({ status: "published" });
    await change("unpublish");
    await change("delete");

    expect((await statusOf(template.id))?.deletedAt).toBeInstanceOf(Date);
    await expect(change("publish")).rejects.toEqual(failsWith("NOT_FOUND"));
    await expect(harness.draft("html", { slug: template.slug })).rejects.toEqual(
      failsWith("SLUG_TAKEN"),
    );
    const audit = await harness.db
      .select({ action: adminAuditLogs.action })
      .from(adminAuditLogs)
      .where(
        and(
          eq(adminAuditLogs.actorUserId, harness.adminUser.id),
          eq(adminAuditLogs.reason, `${template.slug}: delete`),
        ),
      );
    expect(audit).toEqual([{ action: "template_delete" }]);
  });

  it("does not publish content that changed while it was being validated", async () => {
    const template = await harness.complete("design_md");

    await expect(
      changeTemplateStatus(
        {
          ...harness.deps,
          validators: {
            design_md: async () => {
              await harness.upload(template.id, "thumbnail", "image/png", DEV_THUMBNAIL_PNG);
              return [];
            },
          },
        },
        harness.admin,
        template.id,
        { action: "publish" },
      ),
    ).rejects.toEqual(failsWith("INVALID_STATE"));

    expect(await statusOf(template.id)).toMatchObject({ status: "draft" });
  });
});

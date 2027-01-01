import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { billingPeriods, creditOperations, scrapes, templateArtifacts } from "~/db/schema";
import type { DesignLanguage } from "~/features/scrape/types/design-language";
import { handleAdminUploadRequest } from "~/features/templates/services/admin-http";
import {
  getAdminDesignReview,
  ingestDesignMarkdown,
  reprocessTemplateDesign,
  saveTemplateDesignReview,
} from "~/features/templates/services/design-ingestion";
import { handleDetailRequest, handleDownloadRequest } from "~/features/templates/services/http";
import { changeTemplateStatus } from "~/features/templates/services/lifecycle";
import { PUBLICATION_VALIDATORS } from "~/features/templates/services/publication";
import {
  FIXTURE_CONFLICTING_DEFS,
  FIXTURE_TABLE_ORIENTED,
} from "~/features/templates/tests/design-parser-fixtures";
import { DEV_THUMBNAIL_PNG } from "~/features/templates/tests/template-fixtures";
import {
  createTemplateHarness,
  getRequest,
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

const enc = (value: string) => new TextEncoder().encode(value);
const postMd = (md: string) =>
  new Request("http://localhost:3000/api/admin/templates/x/artifacts?kind=design_md", {
    method: "POST",
    headers: { "content-type": "text/markdown; charset=utf-8" },
    body: md,
  });

const CANONICAL_FIXTURE: DesignLanguage = {
  version: 1,
  views: [
    {
      viewport: { width: 1280, height: 800 },
      appearance: "light",
      spacingBaseUnit: 8,
      paints: [
        { id: "p-bg", value: "#faf7f0", alpha: 1, roles: ["canvas"] },
        { id: "p-ink", value: "#1d1b16", alpha: 1, roles: ["text", "action-fill"] },
      ],
      aliases: [
        { id: "a-bg", role: "canvas", paint: "p-bg" },
        { id: "a-ink", role: "text", paint: "p-ink" },
        { id: "a-btn", role: "action-fill", paint: "p-ink" },
      ],
      typography: [
        {
          id: "t-body",
          roles: ["body"],
          properties: {
            "font-family": "Georgia, serif",
            "font-size": "17px",
            "line-height": "26px",
            "font-weight": "400",
          },
        },
      ],
      spacing: [{ property: "padding", value: "16px", roles: ["card"] }],
      shapes: [{ value: "6px", shape: "exact", roles: ["card"] }],
      borders: [],
      shadows: [],
      components: [],
      layouts: [],
      media: [],
      motion: [],
    },
  ],
  responsive: [],
};

describe("DESIGN.md ingestion pipeline integration", () => {
  it("enforces admin authorization on ingestion, reprocessing, and review services", async () => {
    const draft = await harness.draft("design_md");
    for (const [viewer, error] of [
      [harness.guest, AuthenticationError],
      [harness.member, ForbiddenError],
    ] as const) {
      await expect(
        ingestDesignMarkdown(harness.deps, viewer, draft.id, {
          body: enc(FIXTURE_TABLE_ORIENTED),
          contentType: "text/markdown",
        }),
      ).rejects.toBeInstanceOf(error);
      await expect(reprocessTemplateDesign(harness.deps, viewer, draft.id)).rejects.toBeInstanceOf(
        error,
      );
      await expect(getAdminDesignReview(harness.deps, viewer, draft.id)).rejects.toBeInstanceOf(
        error,
      );
      await expect(
        saveTemplateDesignReview(harness.deps, viewer, draft.id, {
          overrides: {},
          preservedAcrossReprocess: true,
        }),
      ).rejects.toBeInstanceOf(error);
    }
  });

  it("ingests via HTTP upload, preserves exact bytes, deduplicates idempotent uploads, and publishes cleanly", async () => {
    const draft = await harness.draft("design_md");
    await harness.upload(draft.id, "thumbnail", "image/png", DEV_THUMBNAIL_PNG);

    const first = await handleAdminUploadRequest(
      draft.id,
      postMd(FIXTURE_TABLE_ORIENTED),
      harness.viewAs(harness.admin),
    );
    expect(first.status).toBe(201);

    const second = await ingestDesignMarkdown(harness.deps, harness.admin, draft.id, {
      body: enc(FIXTURE_TABLE_ORIENTED),
      contentType: "text/markdown",
    });
    expect(second.reusedExisting).toBe(true);

    const published = await changeTemplateStatus(
      { ...harness.deps, validators: PUBLICATION_VALIDATORS },
      harness.admin,
      draft.id,
      { action: "publish" },
    );
    expect(published.status).toBe("published");

    // Detail exposes clean TPL-04 presentation without internal diagnostics/review metadata.
    const detailRes = await handleDetailRequest(draft.slug, harness.viewAs(harness.member));
    const detailText = await detailRes.text();
    expect(detailRes.status).toBe(200);
    expect(detailText).not.toMatch(
      /sourceAssociations|unresolvedReferences|circularReferences|reviewedBy/,
    );
    const detail = JSON.parse(detailText);
    expect(detail.source.content).toBe(FIXTURE_TABLE_ORIENTED);
    expect(detail.presentation.schemaVersion).toBe(2);
    expect(detail.presentation.colors.entries.length).toBeGreaterThanOrEqual(5);
    expect(detail.presentation.overview.origin).toBe("document");

    // Download returns the exact unmodified original bytes.
    const dl = await handleDownloadRequest(
      draft.slug,
      detail.source.artifactId,
      getRequest("/dl"),
      harness.viewAs(harness.member),
    );
    expect(await dl.text()).toBe(FIXTURE_TABLE_ORIENTED);

    // Zero scrape, credit, or billing side effects.
    for (const table of [scrapes, creditOperations, billingPeriods]) {
      await expect(
        harness.db.select().from(table).where(eq(table.userId, harness.memberUser.id)),
      ).resolves.toEqual([]);
    }
  });

  it("blocks stale, unparsed, conflicting, and HTML-without-validator publications", async () => {
    const unparsed = await harness.complete("design_md");
    await expect(
      changeTemplateStatus(
        { ...harness.deps, validators: PUBLICATION_VALIDATORS },
        harness.admin,
        unparsed.id,
        { action: "publish" },
      ),
    ).rejects.toMatchObject({ issues: [{ code: "DESIGN_DATA_UNPARSED" }] });

    const conflicted = await harness.draft("design_md");
    await harness.upload(conflicted.id, "thumbnail", "image/png", DEV_THUMBNAIL_PNG);
    await ingestDesignMarkdown(harness.deps, harness.admin, conflicted.id, {
      body: enc(FIXTURE_CONFLICTING_DEFS),
      contentType: "text/markdown",
    });
    await expect(
      changeTemplateStatus(
        { ...harness.deps, validators: PUBLICATION_VALIDATORS },
        harness.admin,
        conflicted.id,
        { action: "publish" },
      ),
    ).rejects.toMatchObject({ issues: [{ code: "DESIGN_DATA_CONFLICTS" }] });

    // Resolving conflicts through admin review unlocks publication without mutating original MD.
    const review = await getAdminDesignReview(harness.deps, harness.admin, conflicted.id);
    expect(review.conflicts.length).toBeGreaterThanOrEqual(2);
    await saveTemplateDesignReview(harness.deps, harness.admin, conflicted.id, {
      overrides: {
        resolvedConflictIds: review.conflicts.map((c) => c.id),
      },
      notes: "Confirmed intended token values during review.",
      preservedAcrossReprocess: true,
    });
    await expect(
      changeTemplateStatus(
        { ...harness.deps, validators: PUBLICATION_VALIDATORS },
        harness.admin,
        conflicted.id,
        { action: "publish" },
      ),
    ).resolves.toMatchObject({ status: "published" });

    // Stale source check: replacing design_md directly hides stale design_data and blocks publish.
    const stale = await harness.draft("design_md");
    await harness.upload(stale.id, "thumbnail", "image/png", DEV_THUMBNAIL_PNG);
    await ingestDesignMarkdown(harness.deps, harness.admin, stale.id, {
      body: enc(FIXTURE_TABLE_ORIENTED),
      contentType: "text/markdown",
    });
    await harness.upload(
      stale.id,
      "design_md",
      "text/markdown",
      enc("# Updated\n\n## Colors\n\n- Ink (#111111)"),
    );
    const staleDetail = await (
      await handleDetailRequest(stale.slug, harness.viewAs(harness.admin))
    ).json();
    expect(staleDetail.designData).toBeNull();
    expect(staleDetail.presentation).toBeNull();
    await expect(
      changeTemplateStatus(
        { ...harness.deps, validators: PUBLICATION_VALIDATORS },
        harness.admin,
        stale.id,
        { action: "publish" },
      ),
    ).rejects.toMatchObject({ issues: [{ code: "DESIGN_DATA_STALE" }] });
  });

  it("preserves admin review overrides across reprocessing and supports canonical DesignLanguage adaptation", async () => {
    const draft = await harness.draft("design_md");
    await harness.upload(draft.id, "thumbnail", "image/png", DEV_THUMBNAIL_PNG);
    await ingestDesignMarkdown(harness.deps, harness.admin, draft.id, {
      body: enc(FIXTURE_TABLE_ORIENTED),
      contentType: "text/markdown",
    });
    const detailBefore = await (
      await handleDetailRequest(draft.slug, harness.viewAs(harness.admin))
    ).json();
    const firstColorId: string = detailBefore.presentation.colors.entries[0].id;

    await saveTemplateDesignReview(harness.deps, harness.admin, draft.id, {
      overrides: {
        colorOverrides: [
          { targetId: firstColorId, displayName: "Curated Paper", status: "active" },
        ],
      },
      preservedAcrossReprocess: true,
    });
    await reprocessTemplateDesign(harness.deps, harness.admin, draft.id, { force: true });
    const detailAfter = await (
      await handleDetailRequest(draft.slug, harness.viewAs(harness.admin))
    ).json();
    expect(detailAfter.presentation.colors.entries[0].name).toBe("Curated Paper");

    // Re-ingest with changed source marks prior override needs_review rather than silently deleting it.
    await ingestDesignMarkdown(harness.deps, harness.admin, draft.id, {
      body: enc(
        "# Revised\n\n## Palette\n\n| Name | Value |\n| --- | --- |\n| Night | #0f172a |\n",
      ),
      contentType: "text/markdown",
    });
    const reviewAfterChange = await getAdminDesignReview(harness.deps, harness.admin, draft.id);
    expect(reviewAfterChange.review?.overrides?.colorOverrides?.[0]?.status).toBe("needs_review");

    // Canonical DesignLanguage adaptation reuses FIX-12/13 structure without reparsing.
    const canonicalDraft = await harness.draft("design_md");
    await harness.upload(canonicalDraft.id, "thumbnail", "image/png", DEV_THUMBNAIL_PNG);
    const adapted = await ingestDesignMarkdown(harness.deps, harness.admin, canonicalDraft.id, {
      body: enc("# Canonical Export\n\nExact generated markdown."),
      contentType: "text/markdown",
      canonicalLanguage: CANONICAL_FIXTURE,
      sourceUrl: "https://example.test/",
    });
    expect(adapted.validationState).toBe("valid");
    const canonDetail = await (
      await handleDetailRequest(canonicalDraft.slug, harness.viewAs(harness.admin))
    ).json();
    expect(canonDetail.presentation.origin).toBe("extraction");
    expect(canonDetail.presentation.colors.entries).toHaveLength(3);
    expect(
      await harness.db
        .select({ kind: templateArtifacts.kind })
        .from(templateArtifacts)
        .where(eq(templateArtifacts.templateId, canonicalDraft.id)),
    ).toEqual(expect.arrayContaining([{ kind: "design_md" }, { kind: "design_data" }]));
  });

  it("rolls back design_md activation if persisting design_data fails mid-write", async () => {
    const draft = await harness.draft("design_md");
    await harness.upload(draft.id, "thumbnail", "image/png", DEV_THUMBNAIL_PNG);
    const initial = await ingestDesignMarkdown(harness.deps, harness.admin, draft.id, {
      body: enc(FIXTURE_TABLE_ORIENTED),
      contentType: "text/markdown",
    });

    const failOnDesignData: ArtifactStore = {
      name: "fs",
      put: async (input) => {
        if (input.key.includes("/design_data/")) throw new Error("simulated disk failure");
        return harness.store.put(input);
      },
      get: (key, signal) => harness.store.get(key, signal),
      delete: (key) => harness.store.delete(key),
      list: (prefix, limit) => harness.store.list(prefix, limit),
    };

    await expect(
      ingestDesignMarkdown({ ...harness.deps, store: failOnDesignData }, harness.admin, draft.id, {
        body: enc("# New Source\n\n## Colors\n\n- Sky (#0ea5e9)"),
        contentType: "text/markdown",
      }),
    ).rejects.toMatchObject({ code: "STORAGE_FAILED" });

    const rows = await harness.db
      .select()
      .from(templateArtifacts)
      .where(eq(templateArtifacts.templateId, draft.id));
    const activeMd = rows.find((r) => r.kind === "design_md" && r.status === "active");
    expect(activeMd?.id).toBe(initial.sourceArtifact.id);
  });

  it("applies conflict winning values and foundation overrides without mutating original Markdown", async () => {
    const draft = await harness.draft("design_md");
    await harness.upload(draft.id, "thumbnail", "image/png", DEV_THUMBNAIL_PNG);
    await ingestDesignMarkdown(harness.deps, harness.admin, draft.id, {
      body: enc(FIXTURE_CONFLICTING_DEFS),
      contentType: "text/markdown",
    });
    const review = await getAdminDesignReview(harness.deps, harness.admin, draft.id);
    const accentConflict = review.conflicts.find((c) => c.key === "--accent");
    expect(accentConflict).toBeDefined();

    await saveTemplateDesignReview(harness.deps, harness.admin, draft.id, {
      overrides: {
        conflictResolutions: review.conflicts.map((c) => ({
          conflictId: c.id,
          ...(c.id === accentConflict?.id ? { selectedValue: "#2563eb" } : {}),
        })),
      },
      preservedAcrossReprocess: true,
    });

    const detail = await (
      await handleDetailRequest(draft.slug, harness.viewAs(harness.admin))
    ).json();
    expect(detail.source.content).toBe(FIXTURE_CONFLICTING_DEFS);
    const accentEntries = detail.presentation.colors.entries.filter(
      (c: { tokenName?: string }) => c.tokenName === "--accent",
    );
    expect(
      accentEntries.every((c: { resolvedValue?: string }) => c.resolvedValue === "#2563eb"),
    ).toBe(true);
  });
});

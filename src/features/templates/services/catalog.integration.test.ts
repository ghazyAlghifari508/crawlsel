import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { templateArtifacts } from "~/db/schema";
import type { TemplateViewer } from "~/features/templates/services/access";
import { handleCatalogRequest, handleMediaRequest } from "~/features/templates/services/http";
import {
  createTemplateHarness,
  getRequest,
  type TemplateHarness,
} from "~/features/templates/tests/template-harness";

let harness: TemplateHarness;

beforeAll(async () => {
  harness = await createTemplateHarness();
});

afterAll(async () => {
  await harness.dispose();
});

const newMarker = () => `m${randomUUID().replaceAll("-", "")}`;

async function catalog(query: string) {
  const request = getRequest(`/api/templates?${query}`);
  const response = await handleCatalogRequest(request, harness.db);
  expect(response.status).toBe(200);
  const text = await response.text();
  return { text, page: JSON.parse(text) };
}

describe("public catalog", () => {
  it("lists only published templates, with the public fields and nothing else", async () => {
    const marker = newMarker();
    const live = await harness.published("design_md", { name: `Live ${marker}` });
    await harness.complete("design_md", { name: `Draft ${marker}` });
    const withdrawn = await harness.published("html", { name: `Withdrawn ${marker}` });
    await harness.unpublish(withdrawn.id);

    const { text, page } = await catalog(`q=${marker}`);

    expect(page).toMatchObject({ total: 1, page: 1, pageSize: 24, pageCount: 1 });
    expect(Object.keys(page.items[0]).sort()).toEqual([
      "category",
      "favicon",
      "id",
      "name",
      "shortDescription",
      "slug",
      "tags",
      "thumbnail",
      "type",
    ]);
    expect(page.items[0]).toMatchObject({ id: live.id, favicon: null });
    expect(page.items[0].thumbnail.url).toContain(`/api/templates/${live.slug}/thumbnail`);
    expect(text).not.toMatch(/storageKey|Visual direction|licenseId|createdBy/);
    const stored = await harness.db
      .select({ storageKey: templateArtifacts.storageKey })
      .from(templateArtifacts)
      .where(eq(templateArtifacts.templateId, live.id));
    expect(stored).toHaveLength(3);
    for (const { storageKey } of stored) expect(text).not.toContain(storageKey);
  });

  it("filters by type, category and search", async () => {
    const marker = newMarker();
    const design = await harness.published("design_md", {
      name: `A ${marker}`,
      category: "agency",
    });
    const html = await harness.published("html", { name: `B ${marker}`, tags: [`tag-${marker}`] });

    const ids = async (query: string) =>
      (await catalog(query)).page.items.map((item: { id: string }) => item.id);

    await expect(ids(`q=${marker}&type=html`)).resolves.toEqual([html.id]);
    await expect(ids(`q=${marker}&category=agency`)).resolves.toEqual([design.id]);
    await expect(ids(`q=tag-${marker}`)).resolves.toEqual([html.id]);
    // Wildcards typed by a visitor are literal text.
    await expect(ids(`q=${marker.slice(0, -1)}_`)).resolves.toEqual([]);
    await expect(ids(`q=${marker}%25`)).resolves.toEqual([]);
  });

  it("paginates in a stable newest-first order without reaching unpublished rows", async () => {
    const marker = newMarker();
    const created: string[] = [];
    for (let index = 0; index < 3; index += 1) {
      created.push((await harness.published("design_md", { name: `${index} ${marker}` })).id);
    }
    await harness.complete("design_md", { name: `hidden ${marker}` });
    const ids = async (page: number) =>
      (await catalog(`q=${marker}&pageSize=2&page=${page}`)).page.items.map(
        (item: { id: string }) => item.id,
      );

    await expect(ids(1)).resolves.toEqual([created[2], created[1]]);
    await expect(ids(2)).resolves.toEqual([created[0]]);
    await expect(ids(3)).resolves.toEqual([]);
  });

  it("rejects an invalid query", async () => {
    const response = await handleCatalogRequest(
      getRequest("/api/templates?pageSize=500"),
      harness.db,
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ code: "INVALID_REQUEST" });
  });
});

describe("public media", () => {
  it("serves a published thumbnail to guests with revalidation", async () => {
    const live = await harness.published("design_md");
    const path = `/api/templates/${live.slug}/thumbnail`;

    const response = await handleMediaRequest(
      live.slug,
      "thumbnail",
      getRequest(path),
      harness.viewAs(harness.guest),
    );
    const etag = response.headers.get("etag") ?? "";

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("cache-control")).toBe("public, max-age=0, must-revalidate");
    const cached = await handleMediaRequest(
      live.slug,
      "thumbnail",
      getRequest(path, { "if-none-match": etag }),
      harness.viewAs(harness.guest),
    );
    expect(cached.status).toBe(304);

    await harness.unpublish(live.id);
    const withdrawn = await handleMediaRequest(
      live.slug,
      "thumbnail",
      getRequest(path, { "if-none-match": etag }),
      harness.viewAs(harness.guest),
    );
    expect(withdrawn.status).toBe(404);
  });

  it("keeps draft media private to administrators", async () => {
    const draft = await harness.complete("design_md");
    const request = (viewer: TemplateViewer) =>
      handleMediaRequest(draft.slug, "thumbnail", getRequest("/thumbnail"), harness.viewAs(viewer));

    expect((await request(harness.guest)).status).toBe(404);
    expect((await request(harness.member)).status).toBe(404);
    const preview = await request(harness.admin);
    expect(preview.status).toBe(200);
    expect(preview.headers.get("cache-control")).toBe("private, no-store");
  });
});

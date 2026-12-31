import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  handleAdminCreateRequest,
  handleAdminListRequest,
  handleAdminStatusRequest,
  handleAdminUpdateRequest,
  handleAdminUploadRequest,
} from "~/features/templates/services/admin-http";
import { PUBLICATION_VALIDATORS } from "~/features/templates/services/publication";
import { DEV_THUMBNAIL_PNG } from "~/features/templates/tests/template-fixtures";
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

const post = (body: BodyInit, contentType = "application/json", query = "") =>
  new Request(`http://localhost:3000/api/admin/templates${query}`, {
    method: "POST",
    headers: { "content-type": contentType },
    body,
  });

const json = (value: unknown) => post(JSON.stringify(value));

describe("admin template endpoints", () => {
  it("authorizes before reading anything the caller sent", async () => {
    const draft = await harness.draft("design_md");
    const id = draft.id;

    for (const [viewer, status] of [
      [harness.guest, 401],
      [harness.member, 403],
    ] as const) {
      const responses = await Promise.all([
        handleAdminListRequest(
          new Request("http://localhost:3000/?page=nonsense"),
          harness.viewAs(viewer),
        ),
        handleAdminCreateRequest(post("not json"), harness.viewAs(viewer)),
        handleAdminUpdateRequest(id, json({ isAdmin: true }), harness.viewAs(viewer)),
        handleAdminStatusRequest(id, json({ action: "delete" }), harness.viewAs(viewer)),
        handleAdminUploadRequest(
          id,
          post("x", "image/png", "?kind=thumbnail"),
          harness.viewAs(viewer),
        ),
      ]);
      expect(responses.map((response) => response.status)).toEqual([
        status,
        status,
        status,
        status,
        status,
      ]);
    }
  });

  it("creates, updates, uploads and lists a draft", async () => {
    const slug = `dev-http-${randomUUID()}`;
    const created = await handleAdminCreateRequest(
      json({ type: "design_md", slug, name: "HTTP draft" }),
      harness.viewAs(harness.admin),
    );
    expect(created.status).toBe(201);
    const { id } = await created.json();
    harness.track(id);

    const updated = await handleAdminUpdateRequest(
      id,
      json({ shortDescription: "Updated." }),
      harness.viewAs(harness.admin),
    );
    const uploaded = await handleAdminUploadRequest(
      id,
      post(new Uint8Array(DEV_THUMBNAIL_PNG), "image/png", "?kind=thumbnail"),
      harness.viewAs(harness.admin),
    );
    const listed = await handleAdminListRequest(
      new Request("http://localhost:3000/?status=draft&pageSize=50"),
      harness.viewAs(harness.admin),
    );

    expect(updated.status).toBe(200);
    expect(uploaded.status).toBe(201);
    const text = await listed.text();
    expect(text).not.toContain("storageKey");
    const item = JSON.parse(text).items.find((entry: { id: string }) => entry.id === id);
    expect(item).toMatchObject({
      slug,
      shortDescription: "Updated.",
      artifacts: [{ kind: "thumbnail", version: 1 }],
    });
  });

  it("rejects server-controlled fields, oversized files and unknown kinds", async () => {
    const draft = await harness.draft("design_md");

    const forged = await handleAdminCreateRequest(
      json({ type: "html", slug: `x-${randomUUID()}`, name: "x", status: "published" }),
      harness.viewAs(harness.admin),
    );
    const oversized = await handleAdminUploadRequest(
      draft.id,
      post(new Uint8Array(262_145), "image/png", "?kind=favicon"),
      harness.viewAs(harness.admin),
    );
    const unknown = await handleAdminUploadRequest(
      draft.id,
      post("x", "text/plain", "?kind=secret"),
      harness.viewAs(harness.admin),
    );

    expect(forged.status).toBe(400);
    expect(oversized.status).toBe(413);
    expect(unknown.status).toBe(400);
  });

  it("reports why publication is blocked", async () => {
    const complete = await harness.complete("design_md");

    const response = await handleAdminStatusRequest(complete.id, json({ action: "publish" }), {
      ...harness.viewAs(harness.admin),
      validators: PUBLICATION_VALIDATORS,
    });

    expect(response.status).toBe(422);
    await expect(response.json()).resolves.toMatchObject({
      code: "PUBLICATION_BLOCKED",
      issues: [{ code: "VALIDATOR_UNAVAILABLE" }],
    });
  });
});

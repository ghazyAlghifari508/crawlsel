import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getTemplateEntry } from "~/features/templates/services/entry";
import { changeTemplateStatus } from "~/features/templates/services/lifecycle";
import {
  createTemplateHarness,
  type TemplateHarness,
} from "~/features/templates/tests/template-harness";
import { AuthenticationError } from "~/lib/errors";

let harness: TemplateHarness;

beforeAll(async () => {
  harness = await createTemplateHarness();
});

afterAll(async () => {
  await harness.dispose();
});

describe("protected template entry", () => {
  it("returns only identity fields to a signed-in viewer", async () => {
    const live = await harness.published("design_md", {
      name: "Paper Lantern",
      category: "editorial",
      shortDescription: "An editorial design system.",
    });

    const entry = await getTemplateEntry(harness.db, harness.member, live.slug);

    expect(entry).toEqual({
      slug: live.slug,
      type: "design_md",
      name: "Paper Lantern",
      category: "editorial",
      shortDescription: "An editorial design system.",
    });
    // The entry screen must never carry source bytes or design data.
    expect(Object.keys(entry).sort()).toEqual([
      "category",
      "name",
      "shortDescription",
      "slug",
      "type",
    ]);
  });

  it("asks guests to sign in before revealing whether a template exists", async () => {
    const live = await harness.published("html");
    const draft = await harness.complete("design_md");

    for (const slug of [live.slug, draft.slug, "never-published"]) {
      await expect(getTemplateEntry(harness.db, harness.guest, slug)).rejects.toBeInstanceOf(
        AuthenticationError,
      );
    }
  });

  it("hides drafts, unpublished, deleted and unknown templates from members", async () => {
    const draft = await harness.complete("design_md");
    const withdrawn = await harness.published("design_md");
    await harness.unpublish(withdrawn.id);
    const deleted = await harness.complete("html");
    await changeTemplateStatus(harness.deps, harness.admin, deleted.id, { action: "delete" });

    for (const slug of [draft.slug, withdrawn.slug, deleted.slug, "no-such-template"]) {
      await expect(getTemplateEntry(harness.db, harness.member, slug)).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
    }
  });

  it("lets an administrator open a draft", async () => {
    const draft = await harness.complete("html", { name: "Unreleased" });

    const entry = await getTemplateEntry(harness.db, harness.admin, draft.slug);

    expect(entry).toMatchObject({ slug: draft.slug, type: "html", name: "Unreleased" });
  });
});

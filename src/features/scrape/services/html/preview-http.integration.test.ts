import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { scrapeArtifacts, scrapes } from "~/db/schema";
import { writeArtifact } from "~/features/scrape/services/artifacts/service";
import { sanitizePreviewHtml } from "~/features/scrape/services/html/preview";
import { handlePreviewRequest } from "~/features/scrape/services/html/preview-http";
import type { ArtifactDownload } from "~/features/scrape/services/read/artifact";
import {
  buildArtifactResponse,
  handleArtifactRequest,
} from "~/features/scrape/services/read/artifact-http";
import { deleteScrapeHistoryEntry } from "~/features/scrape/services/read/history-delete";
import { createHtmlWorkerFixture } from "~/features/scrape/tests/html-worker-fixture";
import { parseScrapeRequest } from "~/features/scrape/types/request";
import { AuthenticationError } from "~/lib/errors";
import type { FileSystemArtifactStore } from "~/lib/storage/fs-store";

const fixture = createHtmlWorkerFixture();
const { connection } = fixture;

const SOURCE_HTML =
  "<!DOCTYPE html><html><head><title>Preview Fixture</title></head><body><h1>Captured</h1><script>evil()</script><p>Body text here</p></body></html>";

async function completedScrape(
  userId: string,
  options: { withPreview?: boolean; withScreenshot?: boolean } = {},
) {
  const [row] = await connection.db
    .insert(scrapes)
    .values({
      userId,
      sourceUrl: "https://sample.example/page",
      domain: "sample.example",
      title: "Preview Fixture",
      mode: "html",
      request: parseScrapeRequest({
        url: "https://sample.example/page",
        mode: "html",
        settings: { waitMs: 0, includeIframes: false },
      }),
      status: "completed",
      metadata: { mode: "html", stage: "completed", progress: 100 },
    })
    .returning({ id: scrapes.id });
  if (!row) throw new Error("Expected scrape");
  const fs = await fixture.store();
  const html = await writeArtifact(connection.db, fs, {
    userId,
    scrapeId: row.id,
    kind: "html",
    contentType: "text/html; charset=utf-8",
    body: new TextEncoder().encode(SOURCE_HTML),
  });
  const preview =
    options.withPreview === false
      ? null
      : await writeArtifact(connection.db, fs, {
          userId,
          scrapeId: row.id,
          kind: "preview_html",
          contentType: "text/html",
          body: new TextEncoder().encode(sanitizePreviewHtml(SOURCE_HTML)),
        });
  const screenshot =
    options.withScreenshot === false
      ? null
      : await writeArtifact(connection.db, fs, {
          userId,
          scrapeId: row.id,
          kind: "screenshot",
          contentType: "image/jpeg",
          body: new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]),
        });
  return { scrapeId: row.id, fs, html, preview, screenshot };
}

function depsFor(userId: string, fs: FileSystemArtifactStore) {
  return {
    requireUser: async () => ({ id: userId }),
    db: connection.db,
    store: fs,
  };
}

describe("preview HTTP boundary", () => {
  it("serves the sanitized preview artifact only to its owner under a sandboxed policy", async () => {
    const userId = await fixture.owner();
    const scrape = await completedScrape(userId);
    const response = await handlePreviewRequest(
      { id: scrape.scrapeId },
      depsFor(userId, scrape.fs),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("text/html; charset=utf-8");
    expect(response.headers.get("Content-Disposition")).toBe("inline");
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.headers.get("X-Frame-Options")).toBe("SAMEORIGIN");
    expect(response.headers.get("Referrer-Policy")).toBe("no-referrer");
    const csp = response.headers.get("Content-Security-Policy") ?? "";
    expect(csp).toContain("sandbox;");
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("connect-src 'none'");
    expect(csp).toContain("form-action 'none'");
    expect(csp).toContain("frame-ancestors 'self'");
    const body = await response.text();
    expect(body).toContain("<h1>Captured</h1>");
    expect(body).not.toContain("evil()");
    expect(body).toContain("Content-Security-Policy");
  });

  it("denies unauthenticated, cross-tenant, missing-preview and deleted access", async () => {
    const ownerId = await fixture.owner();
    const strangerId = await fixture.owner();
    const scrape = await completedScrape(ownerId);
    const unauthenticated = await handlePreviewRequest(
      { id: scrape.scrapeId },
      {
        requireUser: async () => {
          throw new AuthenticationError();
        },
        db: connection.db,
        store: scrape.fs,
      },
    );
    expect(unauthenticated.status).toBe(401);

    const foreign = await handlePreviewRequest(
      { id: scrape.scrapeId },
      depsFor(strangerId, scrape.fs),
    );
    expect(foreign.status).toBe(404);
    expect(await foreign.text()).not.toContain("Captured");

    const missingPreview = await completedScrape(ownerId, { withPreview: false });
    const missing = await handlePreviewRequest(
      { id: missingPreview.scrapeId },
      depsFor(ownerId, missingPreview.fs),
    );
    expect(missing.status).toBe(404);

    expect(await deleteScrapeHistoryEntry(connection.db, scrape.fs, ownerId, scrape.scrapeId)).toBe(
      true,
    );
    const deleted = await handlePreviewRequest(
      { id: scrape.scrapeId },
      depsFor(ownerId, scrape.fs),
    );
    expect(deleted.status).toBe(404);
    expect(await scrape.fs.get(scrape.preview?.storageKey ?? "")).toBeNull();
  });

  it("validates preview artifact MIME types before serving", async () => {
    const userId = await fixture.owner();
    const [row] = await connection.db
      .insert(scrapes)
      .values({
        userId,
        sourceUrl: "https://sample.example/",
        domain: "sample.example",
        mode: "html",
        request: parseScrapeRequest({ url: "https://sample.example/", mode: "html" }),
        status: "completed",
        metadata: { mode: "html", stage: "completed", progress: 100 },
      })
      .returning({ id: scrapes.id });
    if (!row) throw new Error("Expected scrape");
    const fs = await fixture.store();
    const bad = await writeArtifact(connection.db, fs, {
      userId,
      scrapeId: row.id,
      kind: "preview_html",
      contentType: "text/html",
      body: new TextEncoder().encode("<html><body>ok</body></html>"),
    });
    await connection.db
      .update(scrapeArtifacts)
      .set({ contentType: "text/plain" })
      .where(eq(scrapeArtifacts.id, bad.id));
    const response = await handlePreviewRequest({ id: row.id }, depsFor(userId, fs));
    expect(response.status).toBe(415);
  });
});

describe("artifact HTTP boundary", () => {
  it("serves source HTML as a download and screenshots inline or as an attachment", async () => {
    const userId = await fixture.owner();
    const scrape = await completedScrape(userId);
    const deps = depsFor(userId, scrape.fs);

    const htmlResponse = await handleArtifactRequest(
      { id: scrape.scrapeId, artifactId: scrape.html.id },
      new Request("http://localhost/api/scrape/x/artifact/y"),
      deps,
    );
    expect(htmlResponse.status).toBe(200);
    expect(htmlResponse.headers.get("Content-Type")).toBe("text/html; charset=utf-8");
    expect(htmlResponse.headers.get("Content-Disposition")).toBe(
      'attachment; filename="sample.example-page.html"',
    );
    expect(htmlResponse.headers.get("Content-Security-Policy")).toBe("sandbox; default-src 'none'");
    expect(await htmlResponse.text()).toBe(SOURCE_HTML);

    if (!scrape.screenshot) throw new Error("Expected screenshot artifact");
    const screenshotResponse = await handleArtifactRequest(
      { id: scrape.scrapeId, artifactId: scrape.screenshot.id },
      new Request("http://localhost/api/scrape/x/artifact/y"),
      deps,
    );
    expect(screenshotResponse.status).toBe(200);
    expect(screenshotResponse.headers.get("Content-Type")).toBe("image/jpeg");
    expect(screenshotResponse.headers.get("Content-Disposition")).toBe(
      'inline; filename="sample.example-page-screenshot.jpg"',
    );

    const downloadResponse = await handleArtifactRequest(
      { id: scrape.scrapeId, artifactId: scrape.screenshot.id },
      new Request("http://localhost/api/scrape/x/artifact/y?download=1"),
      deps,
    );
    expect(downloadResponse.headers.get("Content-Disposition")).toBe(
      'attachment; filename="sample.example-page-screenshot.jpg"',
    );
  });

  it("denies cross-tenant, missing, unauthenticated and deleted artifact access", async () => {
    const ownerId = await fixture.owner();
    const strangerId = await fixture.owner();
    const scrape = await completedScrape(ownerId);
    const request = new Request("http://localhost/api/scrape/x/artifact/y");

    const foreign = await handleArtifactRequest(
      { id: scrape.scrapeId, artifactId: scrape.html.id },
      request,
      depsFor(strangerId, scrape.fs),
    );
    expect(foreign.status).toBe(404);
    expect(await foreign.text()).not.toContain("Captured");

    const missing = await handleArtifactRequest(
      { id: scrape.scrapeId, artifactId: "missing-id" },
      request,
      depsFor(ownerId, scrape.fs),
    );
    expect(missing.status).toBe(404);

    const unauthenticated = await handleArtifactRequest(
      { id: scrape.scrapeId, artifactId: scrape.html.id },
      request,
      {
        requireUser: async () => {
          throw new AuthenticationError();
        },
        db: connection.db,
        store: scrape.fs,
      },
    );
    expect(unauthenticated.status).toBe(401);

    await deleteScrapeHistoryEntry(connection.db, scrape.fs, ownerId, scrape.scrapeId);
    const deleted = await handleArtifactRequest(
      { id: scrape.scrapeId, artifactId: scrape.html.id },
      request,
      depsFor(ownerId, scrape.fs),
    );
    expect(deleted.status).toBe(404);
    expect(await scrape.fs.get(scrape.html.storageKey)).toBeNull();
  });

  it("does not serve stored image bytes that fail image validation", async () => {
    const userId = await fixture.owner();
    const scrape = await completedScrape(userId);
    const unsafeSvg = Buffer.from("<svg><script>alert(1)</script></svg>");
    const image = await writeArtifact(connection.db, scrape.fs, {
      userId,
      scrapeId: scrape.scrapeId,
      kind: "image",
      contentType: "image/svg+xml",
      body: unsafeSvg,
    });
    const response = await handleArtifactRequest(
      { id: scrape.scrapeId, artifactId: image.id },
      new Request("http://localhost/api/scrape/x/artifact/y"),
      depsFor(userId, scrape.fs),
    );
    expect(response.status).toBe(415);
    expect(await response.text()).not.toContain(unsafeSvg.toString());
  });

  it("rejects mismatched artifact MIME types when building a response", () => {
    const download: ArtifactDownload = {
      kind: "screenshot",
      filename: "x.jpg",
      contentType: "text/html",
      body: new TextEncoder().encode("<html></html>"),
    };
    const response = buildArtifactResponse(download, { download: false });
    expect(response.status).toBe(415);
  });
});

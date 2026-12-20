import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { scrapeArtifacts, scrapes } from "~/db/schema";
import { writeArtifact } from "~/features/scrape/services/artifacts/service";
import { handleArtifactRequest } from "~/features/scrape/services/read/artifact-http";
import {
  IMAGE_PNG,
  IMAGE_SAFE_SVG,
  imageHttpDeps,
  imageWorkerFixture,
} from "~/features/scrape/tests/image-worker-fixture";
import { parseScrapeRequest } from "~/features/scrape/types/request";
import { AuthenticationError } from "~/lib/errors";

const { connection, owner, store } = imageWorkerFixture;

async function imageScrape(userId: string) {
  const [row] = await connection.db
    .insert(scrapes)
    .values({
      userId,
      sourceUrl: "https://images.fixture.crawlsel.test/formats",
      domain: "images.fixture.crawlsel.test",
      mode: "images",
      request: parseScrapeRequest({
        url: "https://images.fixture.crawlsel.test/formats",
        mode: "images",
      }),
      status: "completed",
      metadata: { mode: "images", stage: "completed", progress: 100 },
    })
    .returning({ id: scrapes.id });
  if (!row) throw new Error("Expected scrape");
  return row.id;
}

describe("Scrape Images artifact security matrix", () => {
  it("serves safe SVG inline and downloads it as an attachment", async () => {
    const userId = await owner();
    const scrapeId = await imageScrape(userId);
    const fs = await store();
    const image = await writeArtifact(connection.db, fs, {
      userId,
      scrapeId,
      kind: "image",
      contentType: "image/svg+xml",
      body: Buffer.from(IMAGE_SAFE_SVG),
    });
    const request = new Request("http://localhost/api/scrape/x/artifact/y");
    const inline = await handleArtifactRequest(
      { id: scrapeId, artifactId: image.id },
      request,
      imageHttpDeps(userId, fs),
    );
    expect(inline.status).toBe(200);
    expect(inline.headers.get("Content-Type")).toBe("image/svg+xml");
    expect(inline.headers.get("Content-Disposition")).toContain("inline;");
    expect(inline.headers.get("Content-Security-Policy")).toBe("sandbox; default-src 'none'");
    expect(await inline.text()).toBe(IMAGE_SAFE_SVG);
    const download = await handleArtifactRequest(
      { id: scrapeId, artifactId: image.id },
      new Request("http://localhost/api/scrape/x/artifact/y?download=1"),
      imageHttpDeps(userId, fs),
    );
    expect(download.status).toBe(200);
    expect(download.headers.get("Content-Disposition")).toContain("attachment;");
  });

  it("rejects active SVG and mismatched stored bytes for inline and download requests", async () => {
    const userId = await owner();
    const scrapeId = await imageScrape(userId);
    const fs = await store();
    const unsafe = await writeArtifact(connection.db, fs, {
      userId,
      scrapeId,
      kind: "image",
      contentType: "image/svg+xml",
      body: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
    });
    const mismatch = await writeArtifact(connection.db, fs, {
      userId,
      scrapeId,
      kind: "image",
      contentType: "image/jpeg",
      body: IMAGE_PNG,
    });
    for (const artifact of [unsafe, mismatch]) {
      for (const suffix of ["", "?download=1"]) {
        const response = await handleArtifactRequest(
          { id: scrapeId, artifactId: artifact.id },
          new Request(`http://localhost/api/scrape/x/artifact/y${suffix}`),
          imageHttpDeps(userId, fs),
        );
        expect(response.status).toBe(415);
        expect(await response.json()).toMatchObject({ code: "ARTIFACT_INVALID" });
      }
    }
  });

  it("supports the other validated formats and denies unauthenticated access", async () => {
    const userId = await owner();
    const scrapeId = await imageScrape(userId);
    const fs = await store();
    const fixtures: Array<[string, Uint8Array, string]> = [
      ["image/png", IMAGE_PNG, "png"],
      ["image/jpeg", new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 0xff, 0xd9]), "jpg"],
      ["image/gif", new TextEncoder().encode("GIF89a1234567890;"), "gif"],
      [
        "image/webp",
        new Uint8Array([
          0x52, 0x49, 0x46, 0x46, 20, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20, 12,
          0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
        ]),
        "webp",
      ],
    ];
    for (const [contentType, body, extension] of fixtures) {
      const image = await writeArtifact(connection.db, fs, {
        userId,
        scrapeId,
        kind: "image",
        contentType,
        body,
      });
      const response = await handleArtifactRequest(
        { id: scrapeId, artifactId: image.id },
        new Request("http://localhost/api/scrape/x/artifact/y?download=1"),
        imageHttpDeps(userId, fs),
      );
      expect(response.status, contentType).toBe(200);
      expect(response.headers.get("Content-Type")).toBe(contentType);
      expect(response.headers.get("Content-Disposition")).toContain(`.${extension}"`);
    }
    const png = await connection.db
      .select()
      .from(scrapeArtifacts)
      .where(eq(scrapeArtifacts.scrapeId, scrapeId))
      .limit(1);
    const unauthenticated = await handleArtifactRequest(
      { id: scrapeId, artifactId: png[0]?.id ?? "" },
      new Request("http://localhost/api/scrape/x/artifact/y"),
      {
        requireUser: async () => {
          throw new AuthenticationError();
        },
        db: connection.db,
        store: fs,
      },
    );
    expect(unauthenticated.status).toBe(401);
  });
});

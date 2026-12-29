import type { Database } from "~/db/index.server";
import { readArtifact } from "~/features/scrape/services/artifacts/service";
import { readScrapeDetail } from "~/features/scrape/services/read/detail";
import type { ArtifactKind } from "~/features/scrape/types/results";
import { safeScrapeFilename } from "~/features/scrape/utils/filename";
import type { ArtifactStore } from "~/lib/storage/artifact-store";

export interface ArtifactDownload {
  kind: ArtifactKind;
  filename: string;
  contentType: string;
  body: Uint8Array;
}

const EXTENSION_BY_CONTENT_TYPE: Record<string, string> = {
  "text/html": "html",
  "text/markdown": "md",
  "text/plain": "txt",
  "application/json": "json",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/svg+xml": "svg",
  "image/x-icon": "ico",
};

const SUFFIX_BY_KIND: Partial<Record<ArtifactKind, string>> = {
  preview_html: "preview",
  screenshot: "screenshot",
};

/**
 * Owner-scoped artifact download. The scrape ownership check runs first so a
 * foreign artifact id cannot even be distinguished from a foreign scrape id.
 */
export async function readOwnedArtifact(
  db: Database,
  store: ArtifactStore,
  input: { artifactId: string; scrapeId: string; userId: string; signal?: AbortSignal },
): Promise<ArtifactDownload> {
  const scrape = await readScrapeDetail(db, { scrapeId: input.scrapeId, userId: input.userId });
  const { row, body } = await readArtifact(db, store, {
    artifactId: input.artifactId,
    userId: input.userId,
    scrapeId: scrape.id,
    ...(input.signal ? { signal: input.signal } : {}),
  });
  const normalized = (row.contentType.split(";")[0] ?? "").trim().toLowerCase();
  const extension = EXTENSION_BY_CONTENT_TYPE[normalized] ?? "bin";
  const suffix = SUFFIX_BY_KIND[row.kind];
  return {
    kind: row.kind,
    filename: safeScrapeFilename(scrape.domain, extension, scrape.sourceUrl, suffix),
    contentType: row.contentType,
    body,
  };
}

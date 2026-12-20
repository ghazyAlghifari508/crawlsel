import type { Database } from "~/db/index.server";
import { readArtifact } from "~/features/scrape/services/artifacts/service";
import { readScrapeDetail } from "~/features/scrape/services/read/detail";
import type { ArtifactStore } from "~/lib/storage/artifact-store";

export interface ArtifactDownload {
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

function safeFilename(id: string, kind: string, contentType: string): string {
  const extension = EXTENSION_BY_CONTENT_TYPE[contentType.split(";")[0]?.trim() ?? ""] ?? "bin";
  return `crawlsel-${kind}-${id.slice(0, 12)}.${extension}`;
}

/**
 * Owner-scoped artifact download. The scrape ownership check runs first so a
 * foreign artifact id cannot even be distinguished from a foreign scrape id.
 */
export async function readOwnedArtifact(
  db: Database,
  store: ArtifactStore,
  input: { artifactId: string; scrapeId: string; userId: string },
): Promise<ArtifactDownload> {
  const scrape = await readScrapeDetail(db, { scrapeId: input.scrapeId, userId: input.userId });
  const { row, body } = await readArtifact(db, store, {
    artifactId: input.artifactId,
    userId: input.userId,
    scrapeId: scrape.id,
  });
  return {
    filename: safeFilename(row.id, row.kind, row.contentType),
    contentType: row.contentType,
    body,
  };
}

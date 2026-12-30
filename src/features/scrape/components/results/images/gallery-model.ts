import type { ScrapeDetail } from "~/features/scrape/services/read/detail";
import type { ScrapeImageDetail } from "~/features/scrape/types/detail";

type DetailArtifact = ScrapeDetail["artifacts"][number];

export interface GalleryItem {
  image: ScrapeImageDetail;
  artifact: DetailArtifact;
}

export interface GalleryModel {
  /** One entry per stored asset; URLs that returned identical bytes share it. */
  items: GalleryItem[];
  failedImages: ScrapeImageDetail[];
  /** Relevant images an extraction limit left out before they were attempted. */
  limitedCount: number;
  formats: string[];
  types: string[];
}

function uniqueSorted(values: ReadonlyArray<string | null>): string[] {
  return [...new Set(values.flatMap((value) => (value ? [value] : [])))].sort();
}

export function buildGalleryModel(
  detail: Pick<ScrapeDetail, "images" | "artifacts" | "metadata">,
): GalleryModel {
  const artifactById = new Map(
    detail.artifacts
      .filter((artifact) => artifact.kind === "image")
      .map((artifact) => [artifact.id, artifact]),
  );
  const itemByArtifact = new Map<string, GalleryItem>();
  for (const image of detail.images) {
    const artifact = image.artifactId ? artifactById.get(image.artifactId) : undefined;
    if (image.status !== "completed" || !artifact) continue;
    const existing = itemByArtifact.get(artifact.id);
    // A classified duplicate keeps the type filter from losing the asset.
    if (!existing || (!existing.image.classification && image.classification)) {
      itemByArtifact.set(artifact.id, { image, artifact });
    }
  }
  const items = [...itemByArtifact.values()];
  return {
    items,
    failedImages: detail.images.filter((image) => image.status === "failed"),
    limitedCount: detail.metadata.limitedImages ?? 0,
    formats: uniqueSorted(items.map(({ image }) => image.format)),
    types: uniqueSorted(items.map(({ image }) => image.classification)),
  };
}

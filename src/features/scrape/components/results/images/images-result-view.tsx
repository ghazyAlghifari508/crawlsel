import { ArrowDownIcon } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import { EmptyState, EmptyStateDescription, EmptyStateTitle } from "~/components/ui/empty-state";
import { copy } from "~/config/copy";
import type { ScrapeDetail } from "~/features/scrape/services/read/detail";
import type { ScrapeImageDetail } from "~/features/scrape/types/detail";
import { artifactUrl } from "~/features/scrape/utils/artifact-url";
import { safeScrapeFilename } from "~/features/scrape/utils/filename";
import { imageExtensionForFormat } from "~/features/scrape/utils/images/candidates";
import { hostnameFromUrl } from "~/features/scrape/utils/images/failures";
import { ImageCard } from "./image-card";
import { ArtifactRequestError, downloadStoredImage } from "./image-result-asset";
import { ImagesFailureSummary } from "./images-failure-summary";

export const LOAD_MORE_BATCH_SIZE = 12;

type DetailArtifact = ScrapeDetail["artifacts"][number];

interface GalleryItem {
  image: ScrapeImageDetail;
  artifact: DetailArtifact;
}

function savedGalleryItems(
  detail: ScrapeDetail,
  artifactById: ReadonlyMap<string, DetailArtifact>,
): GalleryItem[] {
  return detail.images.flatMap((image) => {
    if (image.status !== "completed" || !image.artifactId) return [];
    const artifact = artifactById.get(image.artifactId);
    return artifact ? [{ image, artifact }] : [];
  });
}

/**
 * Verified Scrape Images gallery over owner-scoped stored artifacts: format
 * and classification filters, incremental loading (12 per batch), original
 * source inspection, copy and individual download, plus truthful empty,
 * partial and all-failed states.
 */
export function ImagesResultView({ detail }: { detail: ScrapeDetail }) {
  const [formatFilter, setFormatFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [visibleLimit, setVisibleLimit] = useState(LOAD_MORE_BATCH_SIZE);
  const [prevSourceUrl, setPrevSourceUrl] = useState(detail.sourceUrl);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  if (detail.sourceUrl !== prevSourceUrl) {
    setPrevSourceUrl(detail.sourceUrl);
    setVisibleLimit(LOAD_MORE_BATCH_SIZE);
    setFormatFilter("");
    setTypeFilter("");
  }

  useEffect(
    () => () => {
      clearTimeout(copyTimer.current ?? undefined);
    },
    [],
  );

  const artifactById = new Map(
    detail.artifacts
      .filter((artifact) => artifact.kind === "image")
      .map((artifact) => [artifact.id, artifact]),
  );
  const savedItems = savedGalleryItems(detail, artifactById);
  const failedImages = detail.images.filter((image) => image.status === "failed");
  const saved = savedItems.length;
  const failed = failedImages.length;
  const imageOutcome = detail.metadata.imageOutcome ?? null;
  const discoveredCount =
    detail.metadata.discoveredImages ?? Math.max(detail.images.length, saved + failed);
  const formats = [
    ...new Set(savedItems.flatMap((item) => (item.image.format ? [item.image.format] : []))),
  ].sort();
  const types = [
    ...new Set(
      savedItems.flatMap((item) => (item.image.classification ? [item.image.classification] : [])),
    ),
  ].sort();
  const visible = savedItems.filter(
    (item) =>
      (!formatFilter || item.image.format === formatFilter) &&
      (!typeFilter || item.image.classification === typeFilter),
  );
  const hasFilter = formatFilter !== "" || typeFilter !== "";
  const displayed = visible.slice(0, visibleLimit);
  const displayedCount = displayed.length;
  const totalCount = visible.length;
  const remainingCount = Math.max(0, totalCount - displayedCount);
  const nextBatchCount = Math.min(LOAD_MORE_BATCH_SIZE, remainingCount);
  const hasMore = remainingCount > 0;
  const progressPct = totalCount > 0 ? Math.round((displayedCount / totalCount) * 100) : 0;
  const host = hostnameFromUrl(detail.sourceUrl) ?? copy.imagesResult.sourceHostFallback;

  function changeFormat(value: string) {
    setFormatFilter(value);
    setVisibleLimit(LOAD_MORE_BATCH_SIZE);
  }

  function changeType(value: string) {
    setTypeFilter(value);
    setVisibleLimit(LOAD_MORE_BATCH_SIZE);
  }

  function resetFilters() {
    setFormatFilter("");
    setTypeFilter("");
    setVisibleLimit(LOAD_MORE_BATCH_SIZE);
  }

  async function handleCopy(image: ScrapeImageDetail) {
    setNotice(null);
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(image.url);
      setCopiedId(image.id);
      clearTimeout(copyTimer.current ?? undefined);
      copyTimer.current = setTimeout(() => {
        setCopiedId((current) => (current === image.id ? null : current));
      }, 1500);
    } catch {
      setNotice(copy.imagesResult.copyFailed);
    }
  }

  async function handleDownload(item: GalleryItem) {
    if (downloadingId) return;
    setDownloadingId(item.image.id);
    setNotice(null);
    try {
      const filename = safeScrapeFilename(
        detail.domain,
        imageExtensionForFormat(item.image.format),
        item.image.url,
      );
      await downloadStoredImage({
        url: artifactUrl(detail.id, item.artifact.id, { download: true }),
        filename,
      });
    } catch (error) {
      setNotice(
        error instanceof ArtifactRequestError ? error.message : copy.imagesResult.downloadFailed,
      );
    } finally {
      setDownloadingId(null);
    }
  }

  return (
    <section className="result images-result" aria-label={copy.imagesResult.sectionLabel}>
      <header className="images-result__head">
        <h2 id="result-title" className="result__title">
          Image gallery
        </h2>
        <a
          className="images-result__source"
          href={detail.sourceUrl}
          target="_blank"
          rel="noreferrer"
          title={detail.sourceUrl}
        >
          {host}
        </a>
      </header>

      {saved > 0 ? (
        <div className="images-result__toolbar">
          <p className="images-result__summary">
            {hasFilter
              ? copy.imagesResult.summaryFiltered(visible.length, saved)
              : copy.imagesResult.summaryAvailable(saved)}
          </p>
          {formats.length > 0 || types.length > 0 ? (
            <div className="images-result__filters">
              {formats.length > 0 ? (
                <label className="images-result__filter">
                  <span>{copy.imagesResult.formatFilter}</span>
                  <select
                    aria-label={copy.imagesResult.formatFilter}
                    value={formatFilter}
                    onChange={(event) => changeFormat(event.target.value)}
                  >
                    <option value="">{copy.imagesResult.allOption}</option>
                    {formats.map((format) => (
                      <option key={format} value={format}>
                        {format}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              {types.length > 0 ? (
                <label className="images-result__filter">
                  <span>{copy.imagesResult.typeFilter}</span>
                  <select
                    aria-label={copy.imagesResult.typeFilter}
                    value={typeFilter}
                    onChange={(event) => changeType(event.target.value)}
                  >
                    <option value="">{copy.imagesResult.allOption}</option>
                    {types.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              {hasFilter ? (
                <button
                  type="button"
                  className="button-ghost images-result__reset"
                  onClick={resetFilters}
                >
                  {copy.imagesResult.resetFilters}
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {failed > 0 ? (
        <ImagesFailureSummary
          failedImages={failedImages}
          variant={saved > 0 ? "notice" : "empty"}
          discoveredCount={discoveredCount}
          savedCount={saved}
        />
      ) : null}

      {notice ? (
        <p className="notice notice--error" role="alert">
          {notice}
        </p>
      ) : null}

      {displayed.length > 0 ? (
        <>
          <div className="images-result__grid">
            {displayed.map((item) => (
              <ImageCard
                key={item.image.id}
                image={item.image}
                src={artifactUrl(detail.id, item.artifact.id)}
                byteLength={item.artifact.byteLength}
                copied={copiedId === item.image.id}
                downloading={downloadingId === item.image.id}
                onCopy={() => void handleCopy(item.image)}
                onDownload={() => void handleDownload(item)}
              />
            ))}
          </div>
          {totalCount > LOAD_MORE_BATCH_SIZE ? (
            <footer className="images-result__footer">
              <p className="images-result__progress-label">
                {copy.imagesResult.summaryFiltered(displayedCount, totalCount)}
              </p>
              <div
                role="progressbar"
                aria-valuenow={displayedCount}
                aria-valuemin={0}
                aria-valuemax={totalCount}
                aria-label={copy.imagesResult.progressLabel}
                className="images-result__progress"
              >
                <span
                  className="images-result__progress-fill"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              {hasMore ? (
                <button
                  type="button"
                  className="button-secondary images-result__load-more"
                  onClick={() => setVisibleLimit((current) => current + LOAD_MORE_BATCH_SIZE)}
                >
                  {copy.imagesResult.loadMore(nextBatchCount)}
                  <ArrowDownIcon size={16} aria-hidden="true" />
                </button>
              ) : null}
            </footer>
          ) : null}
        </>
      ) : detail.images.length === 0 ? (
        <EmptyState variant="compact">
          {imageOutcome === "empty" ? (
            <>
              <EmptyStateTitle as="h3">{copy.imagesResult.emptyTitle}</EmptyStateTitle>
              <EmptyStateDescription>{copy.imagesResult.emptyBody}</EmptyStateDescription>
            </>
          ) : (
            <EmptyStateDescription>{copy.imagesResult.emptyGeneric}</EmptyStateDescription>
          )}
        </EmptyState>
      ) : saved > 0 ? (
        <EmptyState variant="compact">
          <EmptyStateTitle as="h3">{copy.imagesResult.filterEmpty}</EmptyStateTitle>
          <EmptyStateDescription>{copy.imagesResult.filterEmptyBody}</EmptyStateDescription>
        </EmptyState>
      ) : null}
    </section>
  );
}

import {
  ArrowSquareOutIcon,
  CheckIcon,
  CircleNotchIcon,
  CopyIcon,
  DownloadSimpleIcon,
} from "@phosphor-icons/react";
import { useState } from "react";
import { copy } from "~/config/copy";
import type { ScrapeImageDetail } from "~/features/scrape/types/detail";
import {
  formatByteSize,
  previewFailureMessage,
  readArtifactFailure,
  shortUrl,
} from "./image-result-asset";

function PreviewFailure({
  failure,
  onRetry,
}: {
  failure: { code: string; message: string };
  onRetry: () => void;
}) {
  const retryable =
    failure.code !== "UNAUTHENTICATED" &&
    failure.code !== "INVALID_REQUEST" &&
    failure.code !== "ARTIFACT_INVALID";
  return (
    <div className="image-card__failure">
      <p>{failure.message}</p>
      {retryable ? (
        <button type="button" className="button-secondary image-card__retry" onClick={onRetry}>
          {copy.imagesResult.retryPreview}
        </button>
      ) : null}
    </div>
  );
}

function ImagePreview({ image, src }: { image: ScrapeImageDetail; src: string }) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<"loading" | "loaded" | "failed">("loading");
  const [failure, setFailure] = useState<{ code: string; message: string } | null>(null);

  async function diagnose() {
    setState("failed");
    try {
      const response = await fetch(src);
      if (response.ok) {
        setFailure({ code: "DECODE_FAILED", message: previewFailureMessage("DECODE_FAILED") });
        return;
      }
      const failed = await readArtifactFailure(response);
      setFailure({ code: failed.code, message: previewFailureMessage(failed.code) });
    } catch {
      setFailure({ code: "NETWORK", message: previewFailureMessage("NETWORK") });
    }
  }

  function retry() {
    setState("loading");
    setFailure(null);
    setAttempt((value) => value + 1);
  }

  return (
    <div className="image-card__preview">
      {state === "loading" ? (
        <output className="image-card__loading">{copy.imagesResult.loadingImage}</output>
      ) : null}
      {state !== "failed" ? (
        <img
          key={attempt}
          className="image-card__image"
          src={src}
          alt={image.evidence.alt ?? ""}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => setState("loaded")}
          onError={() => void diagnose()}
        />
      ) : failure ? (
        <PreviewFailure failure={failure} onRetry={retry} />
      ) : (
        <p className="image-card__failure">{copy.imagesResult.previewFailed}</p>
      )}
    </div>
  );
}

function imageMetadataParts(image: ScrapeImageDetail, byteLength: number | null): string[] {
  const parts: string[] = [];
  if (image.format) parts.push(image.format);
  if (image.width && image.height) parts.push(`${image.width} × ${image.height}`);
  if (image.classification) parts.push(image.classification);
  if (byteLength !== null) parts.push(formatByteSize(byteLength));
  return parts;
}

export interface ImageCardProps {
  image: ScrapeImageDetail;
  src: string;
  byteLength: number | null;
  copied: boolean;
  downloading: boolean;
  onCopy: () => void;
  onDownload: () => void;
}

function isHttpUrl(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

/** One stored gallery card backed by a real owner-scoped image artifact. */
export function ImageCard({
  image,
  src,
  byteLength,
  copied,
  downloading,
  onCopy,
  onDownload,
}: ImageCardProps) {
  const metadata = imageMetadataParts(image, byteLength);
  const canOpenOriginal = isHttpUrl(image.url);
  return (
    <article className="image-card">
      <ImagePreview image={image} src={src} />
      <div className="image-card__body">
        <p className="image-card__meta">
          {metadata.length > 0 ? metadata.join(" · ") : copy.imagesResult.metadataUnavailable}
        </p>
        <details className="image-card__source">
          <summary title={image.url}>{shortUrl(image.url)}</summary>
          <p className="image-card__url">{image.url}</p>
        </details>
        <div className="image-card__actions">
          <button
            type="button"
            className="image-card__action"
            onClick={onDownload}
            disabled={downloading}
            aria-label={copy.imagesResult.download}
            title={copy.imagesResult.download}
          >
            {downloading ? (
              <CircleNotchIcon size={16} weight="bold" aria-hidden="true" className="spin" />
            ) : (
              <DownloadSimpleIcon size={16} aria-hidden="true" />
            )}
          </button>
          {canOpenOriginal ? (
            <a
              className="image-card__action"
              href={image.url}
              target="_blank"
              rel="noreferrer"
              aria-label={copy.imagesResult.openOriginal}
              title={copy.imagesResult.openOriginal}
            >
              <ArrowSquareOutIcon size={16} aria-hidden="true" />
            </a>
          ) : null}
          <button
            type="button"
            className="image-card__action"
            onClick={onCopy}
            aria-label={copied ? copy.imagesResult.copiedUrl : copy.imagesResult.copyUrl}
            title={copied ? copy.imagesResult.copiedUrl : copy.imagesResult.copyUrl}
          >
            {copied ? (
              <CheckIcon size={16} weight="bold" aria-hidden="true" />
            ) : (
              <CopyIcon size={16} aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
    </article>
  );
}

import {
  ArrowSquareOutIcon,
  CheckIcon,
  CircleNotchIcon,
  CopyIcon,
  DownloadSimpleIcon,
} from "@phosphor-icons/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { copy } from "~/config/copy";
import type { ScrapeImageDetail } from "~/features/scrape/types/detail";
import {
  formatByteSize,
  imageFilenameFromUrl,
  isVectorImageFormat,
  previewFailureMessage,
  readArtifactFailure,
  supportsTransparency,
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
  const imageRef = useRef<HTMLImageElement>(null);
  const vector = isVectorImageFormat(image.format);
  const previewClassName = [
    "image-card__preview",
    vector ? "image-card__preview--vector" : "",
    supportsTransparency(image.format) ? "image-card__preview--transparent" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const diagnose = useCallback(async () => {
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
  }, [src]);

  function retry() {
    setState("loading");
    setFailure(null);
    setAttempt((value) => value + 1);
  }

  // Hydrated images can finish loading before React attaches onLoad.
  useEffect(() => {
    const node = imageRef.current;
    if (state !== "loading" || !node?.complete) return;
    if (node.naturalWidth > 0) setState("loaded");
    else void diagnose();
  }, [diagnose, state]);

  return (
    <div className={previewClassName} aria-busy={state === "loading" ? true : undefined}>
      {state === "loading" ? (
        <output className="image-card__loading">{copy.imagesResult.loadingImage}</output>
      ) : null}
      {state !== "failed" ? (
        <img
          key={attempt}
          ref={imageRef}
          className={vector ? "image-card__image image-card__image--vector" : "image-card__image"}
          src={src}
          alt={image.evidence.alt ?? ""}
          width={!vector && image.width ? image.width : undefined}
          height={!vector && image.height ? image.height : undefined}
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

function imageDetailParts(image: ScrapeImageDetail, byteLength: number | null): string[] {
  const parts: string[] = [];
  if (image.width && image.height) parts.push(`${image.width} × ${image.height}`);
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
  const details = imageDetailParts(image, byteLength);
  const filename = imageFilenameFromUrl(image.url) ?? copy.imagesResult.untitledImage;
  const formatLabel = image.format ? image.format.toUpperCase() : null;
  const canOpenOriginal = isHttpUrl(image.url);
  return (
    <article className="image-card">
      <ImagePreview image={image} src={src} />
      <div className="image-card__body">
        <p className="image-card__filename" title={filename}>
          {filename}
        </p>
        <p className="image-card__meta">
          {details.length > 0 ? details.join(" · ") : copy.imagesResult.metadataUnavailable}
        </p>
        <div className="image-card__footer">
          {formatLabel || image.classification ? (
            <span className="image-card__format">
              {formatLabel}
              {formatLabel && image.classification ? " · " : null}
              {image.classification ? (
                <span className="image-card__type">{image.classification}</span>
              ) : null}
            </span>
          ) : null}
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
                title={`${copy.imagesResult.openOriginal} — ${image.url}`}
              >
                <ArrowSquareOutIcon size={16} aria-hidden="true" />
              </a>
            ) : null}
            <button
              type="button"
              className="image-card__action"
              onClick={onCopy}
              aria-label={copied ? copy.imagesResult.copiedUrl : copy.imagesResult.copyUrl}
              title={
                copied ? copy.imagesResult.copiedUrl : `${copy.imagesResult.copyUrl} — ${image.url}`
              }
            >
              {copied ? (
                <CheckIcon size={16} weight="bold" aria-hidden="true" />
              ) : (
                <CopyIcon size={16} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}

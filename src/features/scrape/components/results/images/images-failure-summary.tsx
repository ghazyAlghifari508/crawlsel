import {
  ArrowSquareOutIcon,
  CaretDownIcon,
  CaretUpIcon,
  CheckIcon,
  CopyIcon,
} from "@phosphor-icons/react";
import { useEffect, useId, useRef, useState } from "react";
import { copy } from "~/config/copy";
import type { ScrapeImageDetail } from "~/features/scrape/types/detail";
import { groupImageFailures, hostnameFromUrl } from "~/features/scrape/utils/images/failures";
import { shortUrl } from "./image-result-asset";

export interface ImagesFailureSummaryProps {
  failedImages: readonly ScrapeImageDetail[];
  /**
   * `empty` is the single all-failed state and owns the counters. `notice` is
   * the one-line partial-failure hint shown above a gallery that still works.
   */
  variant: "notice" | "empty";
  discoveredCount: number;
  savedCount: number;
}

/** Partial and all-failed presentation grouped strictly by typed failure code. */
export function ImagesFailureSummary({
  failedImages,
  variant,
  discoveredCount,
  savedCount,
}: ImagesFailureSummaryProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const instanceId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const detailId = `image-failure-detail-${instanceId}`;

  useEffect(
    () => () => {
      clearTimeout(timer.current ?? undefined);
    },
    [],
  );

  if (failedImages.length === 0) return null;
  const groups = groupImageFailures(failedImages);

  async function copyUrl(image: ScrapeImageDetail) {
    try {
      await navigator.clipboard.writeText(image.url);
      setCopiedId(image.id);
      clearTimeout(timer.current ?? undefined);
      timer.current = setTimeout(() => setCopiedId(null), 1500);
    } catch {
      setCopiedId(null);
    }
  }

  const toggle = (
    <button
      type="button"
      className="button-ghost images-failures__toggle"
      onClick={() => setIsOpen((value) => !value)}
      aria-expanded={isOpen}
      aria-controls={detailId}
    >
      <span>
        {isOpen ? copy.imagesResult.failureDetailsHide : copy.imagesResult.failureDetailsShow}
      </span>
      {isOpen ? (
        <CaretUpIcon size={14} aria-hidden="true" />
      ) : (
        <CaretDownIcon size={14} aria-hidden="true" />
      )}
    </button>
  );

  return (
    <div className={`images-failures images-failures--${variant}`}>
      {variant === "empty" ? (
        <>
          <div className="images-failures__panel">
            <p className="images-failures__title">{copy.imagesResult.allFailedTitle}</p>
            <dl className="images-failures__counts">
              <div>
                <dt>{copy.imagesResult.discoveredLabel}</dt>
                <dd>{discoveredCount}</dd>
              </div>
              <div>
                <dt>{copy.imagesResult.storedLabel}</dt>
                <dd>{savedCount}</dd>
              </div>
            </dl>
            <p className="images-failures__body">{copy.imagesResult.allFailedBody}</p>
            <div>
              <p className="images-failures__causes-title">{copy.imagesResult.causesLabel}</p>
              <ul className="images-failures__causes">
                {groups.map((group) => (
                  <li key={group.categoryKey}>
                    <span>{copy.imagesResult.failureCategories[group.categoryKey].label}</span>
                    <span className="images-failures__cause-count">{group.count}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
          {toggle}
        </>
      ) : (
        <div className="images-failures__notice-row">
          <p className="images-failures__notice">
            {copy.imagesResult.partialNotice(failedImages.length)}
          </p>
          {toggle}
        </div>
      )}

      {isOpen ? (
        <div id={detailId} className="images-failures__details">
          {groups.map((group) => {
            const meta = copy.imagesResult.failureCategories[group.categoryKey];
            return (
              <div key={group.categoryKey} className="images-failures__group">
                <div className="images-failures__group-head">
                  <span className="images-failures__badge">{meta.label}</span>
                  <span className="images-failures__count-badge">
                    <span aria-hidden="true">{group.count}</span>
                    <span className="sr-only">
                      {copy.imagesResult.failedItemCount(group.count)}
                    </span>
                  </span>
                  <span className="images-failures__hint">{meta.actionHint}</span>
                </div>
                <ul className="images-failures__items">
                  {group.images.map((image) => {
                    const host = hostnameFromUrl(image.url);
                    const copied = copiedId === image.id;
                    return (
                      <li key={image.id} className="images-failures__item">
                        <div className="images-failures__item-info">
                          {host ? (
                            <span className="images-failures__host">{host}</span>
                          ) : (
                            <span className="images-failures__host">
                              {copy.imagesResult.sourceHostFallback}
                            </span>
                          )}
                          {image.format ? (
                            <span className="images-failures__format">{image.format}</span>
                          ) : null}
                          <p className="images-failures__url" title={image.url}>
                            {shortUrl(image.url, 60)}
                          </p>
                        </div>
                        <div className="images-failures__item-actions">
                          {/^https?:\/\//i.test(image.url) ? (
                            <a
                              className="image-card__action"
                              href={image.url}
                              target="_blank"
                              rel="noreferrer"
                              aria-label={copy.imagesResult.openOriginal}
                              title={copy.imagesResult.openOriginal}
                            >
                              <ArrowSquareOutIcon size={14} aria-hidden="true" />
                            </a>
                          ) : null}
                          <button
                            type="button"
                            className="image-card__action"
                            onClick={() => void copyUrl(image)}
                            aria-label={
                              copied ? copy.imagesResult.copiedUrl : copy.imagesResult.copyUrl
                            }
                            title={copied ? copy.imagesResult.copiedUrl : copy.imagesResult.copyUrl}
                          >
                            {copied ? (
                              <CheckIcon size={14} weight="bold" aria-hidden="true" />
                            ) : (
                              <CopyIcon size={14} aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

import { ArrowSquareOutIcon, FileTextIcon, ImageSquareIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { templatesCopy } from "~/config/copy-templates";
import type { TemplateDesignPresentation } from "~/features/templates/types/design-presentation";
import type { TemplateDetail } from "~/features/templates/types/detail";
import { safeHttpUrl } from "~/lib/safe-url";
import { templateCategoryLabel } from "../../labels";
import { overviewNarrative } from "../presentation-utils";

/**
 * Screenshot and template identity. The screenshot is the actual stored
 * artifact delivered through the authorized media route; a missing or failed
 * image leaves a neutral frame rather than a fabricated preview.
 */
export function DetailOverviewSection({
  detail,
  presentation,
}: {
  detail: TemplateDetail;
  presentation: TemplateDesignPresentation | null;
}) {
  const labels = templatesCopy.detail;
  const [imageFailed, setImageFailed] = useState(false);
  const thumbnail = detail.thumbnail;
  const sourceUrl = safeHttpUrl(detail.originalUrl);
  const authorUrl = safeHttpUrl(detail.author?.url);
  const description =
    detail.shortDescription ?? detail.description ?? presentation?.overview?.summary ?? null;
  const narrative = overviewNarrative(presentation?.overview);
  const identity = narrative.identity.filter((text) => text !== description);
  const showThumbnail = thumbnail !== null && !imageFailed;

  return (
    <header className="tpl-doc__hero">
      {showThumbnail ? (
        <figure className="tpl-doc__shot">
          <img
            src={thumbnail.url}
            alt={thumbnail.alt}
            width={thumbnail.width ?? undefined}
            height={thumbnail.height ?? undefined}
            loading="eager"
            decoding="async"
            fetchPriority="high"
            onError={() => setImageFailed(true)}
          />
        </figure>
      ) : (
        <div className="tpl-doc__shot tpl-doc__shot--empty" aria-hidden="true">
          <ImageSquareIcon size={28} aria-hidden="true" />
        </div>
      )}

      <div className="tpl-doc__identity">
        <h1 className="tpl-doc__title">{detail.name}</h1>
        {description ? <p className="tpl-doc__description">{description}</p> : null}

        <div className="tpl-doc__meta">
          {detail.category ? (
            <span className="tpl-doc__meta-item">
              <span className="tpl-doc__meta-label">{labels.categoryLabel}</span>
              <span>{templateCategoryLabel(detail.category)}</span>
            </span>
          ) : null}
          {sourceUrl ? (
            <a
              className="tpl-doc__source-link"
              href={sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              <span>{labels.sourceWebsite}</span>
              <ArrowSquareOutIcon size={13} weight="regular" aria-hidden="true" />
            </a>
          ) : null}
          {detail.author ? (
            <span className="tpl-doc__meta-item">
              <span className="tpl-doc__meta-label">Author</span>
              {authorUrl ? (
                <a
                  className="tpl-doc__source-link"
                  href={authorUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {detail.author.name}
                  <ArrowSquareOutIcon size={13} weight="regular" aria-hidden="true" />
                </a>
              ) : (
                <span>{detail.author.name}</span>
              )}
            </span>
          ) : null}
          {detail.license.id || detail.license.notes ? (
            <span className="tpl-doc__meta-item">
              <FileTextIcon size={13} weight="regular" aria-hidden="true" />
              <span className="tpl-doc__meta-label">{labels.license}</span>
              <span>{[detail.license.id, detail.license.notes].filter(Boolean).join(" — ")}</span>
            </span>
          ) : null}
        </div>

        {identity.length > 0 ? (
          <div className="tpl-doc__overview-copy">
            {identity.map((text) => (
              <p key={text}>{text}</p>
            ))}
          </div>
        ) : null}

        {narrative.principles.length > 0 ? (
          <ul className="tpl-doc__principles">
            {narrative.principles.map((principle) => (
              <li key={principle}>{principle}</li>
            ))}
          </ul>
        ) : null}

        {narrative.appearance || narrative.personality.length > 0 ? (
          <p className="tpl-doc__identity-traits">
            {[
              narrative.appearance ? `Appearance: ${narrative.appearance}` : null,
              narrative.personality.length > 0
                ? `Personality: ${narrative.personality.join(", ")}`
                : null,
            ]
              .filter((part): part is string => Boolean(part))
              .join(" · ")}
          </p>
        ) : null}
      </div>
    </header>
  );
}

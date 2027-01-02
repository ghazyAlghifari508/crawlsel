import { FileTextIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { templatesCopy } from "~/config/copy-templates";
import type { CatalogTemplate } from "~/features/templates/types/catalog";
import { templateCategoryLabel } from "../../labels";

function RelatedThumbnail({ template }: { template: CatalogTemplate }) {
  const [failed, setFailed] = useState(false);
  if (!template.thumbnail || failed) {
    return (
      <span className="tpl-related__frame tpl-related__frame--empty" aria-hidden="true">
        <FileTextIcon size={20} aria-hidden="true" />
      </span>
    );
  }
  return (
    <span className="tpl-related__frame">
      <img
        src={template.thumbnail.url}
        alt={template.thumbnail.alt}
        width={template.thumbnail.width ?? undefined}
        height={template.thumbnail.height ?? undefined}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
      />
    </span>
  );
}

/**
 * Bounded related published DESIGN.md templates from the detail payload.
 * Omitted when the server returned no related entries.
 */
export function DetailRelatedSection({
  related,
  currentId,
}: {
  related: readonly CatalogTemplate[];
  currentId: string;
}) {
  const items = related.filter((item) => item.id !== currentId).slice(0, 4);
  if (items.length === 0) return null;
  return (
    <section className="tpl-doc-section tpl-related-section" aria-labelledby="tpl-related-heading">
      <h2 id="tpl-related-heading" className="tpl-doc-section__title">
        {templatesCopy.detail.relatedTitle}
      </h2>
      <ul className="tpl-related">
        {items.map((template) => (
          <li key={template.id} className="tpl-related__item">
            <Link
              to="/templates/$slug"
              params={{ slug: template.slug }}
              preload={false}
              className="tpl-related__link"
            >
              <RelatedThumbnail template={template} />
              <span className="tpl-related__caption">
                <span className="tpl-related__name">{template.name}</span>
                <span className="tpl-related__category">
                  {templateCategoryLabel(template.category)}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

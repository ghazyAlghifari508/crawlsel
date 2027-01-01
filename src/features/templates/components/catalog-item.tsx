import { FileTextIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import type { CatalogTemplate } from "~/features/templates/types/catalog";
import { templateCategoryLabel } from "./labels";

/**
 * Thumbnail-first catalog entry. The whole item is one link; the type is
 * already established by the selected tab, and opening the template is where
 * authentication happens, so no per-item badge, lock or action is rendered.
 */
export function TemplateCatalogItem({
  template,
  eager = false,
}: {
  template: CatalogTemplate;
  /** The first row loads eagerly so the grid paints without a blank flash. */
  eager?: boolean;
}) {
  return (
    <li className="templates-item">
      <Link
        to="/templates/$slug"
        params={{ slug: template.slug }}
        // A protected destination must not start an authenticated load on hover.
        preload={false}
        className="templates-item__link"
      >
        <TemplateThumbnail template={template} eager={eager} />
        <span className="templates-item__caption">
          <span className="templates-item__name">{template.name}</span>
          <span className="templates-item__category">
            {templateCategoryLabel(template.category)}
          </span>
        </span>
      </Link>
    </li>
  );
}

/** A missing or failing thumbnail keeps the frame and shows a neutral mark. */
function TemplateThumbnail({ template, eager }: { template: CatalogTemplate; eager: boolean }) {
  const [failed, setFailed] = useState(false);
  const thumbnail = template.thumbnail;

  if (!thumbnail || failed) {
    return (
      <span className="templates-item__frame templates-item__frame--empty" aria-hidden="true">
        <FileTextIcon size={20} aria-hidden="true" />
      </span>
    );
  }

  return (
    <span className="templates-item__frame">
      <img
        src={thumbnail.url}
        alt={thumbnail.alt}
        width={thumbnail.width ?? undefined}
        height={thumbnail.height ?? undefined}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        fetchPriority={eager ? "high" : undefined}
        onError={() => setFailed(true)}
      />
    </span>
  );
}

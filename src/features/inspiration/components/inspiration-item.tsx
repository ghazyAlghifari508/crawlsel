import { Link } from "@tanstack/react-router";
import { inspirationCategoryLabel } from "../categories";
import type { InspirationWebsite } from "../types";

/**
 * One gallery reference: a real screenshot above the site name, source domain
 * and a single category label. The whole item is the link; there is no card
 * frame, badge, overlay or per-item action.
 */
export function InspirationItem({
  website,
  eager = false,
}: {
  website: InspirationWebsite;
  /** The first row loads eagerly so the gallery paints without a blank flash. */
  eager?: boolean;
}) {
  return (
    <li className="inspiration-item">
      <Link
        to="/inspiration/$slug"
        params={{ slug: website.slug }}
        className="inspiration-item__link"
      >
        <img
          className="inspiration-item__image"
          src={website.thumbnail.src}
          alt={website.thumbnail.alt}
          width={website.thumbnail.width}
          height={website.thumbnail.height}
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          fetchPriority={eager ? "high" : undefined}
        />
        <span className="inspiration-item__caption">
          <span className="inspiration-item__meta">
            <span className="inspiration-item__name">{website.name}</span>
            <span className="inspiration-item__category">
              {inspirationCategoryLabel(website.category)}
            </span>
          </span>
          <span className="inspiration-item__domain">{website.domain}</span>
        </span>
      </Link>
    </li>
  );
}

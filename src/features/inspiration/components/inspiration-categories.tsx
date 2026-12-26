import { Link } from "@tanstack/react-router";
import { inspirationCopy } from "~/config/copy-inspiration";
import type { InspirationCategoryFilter, InspirationSearch } from "../types";

/**
 * Restrained horizontal category filter. Each option is a real link carrying
 * `?category=` so a filtered view can be shared and restored. Active state is
 * exact (path plus search), so `All` never stays lit on a filtered view; the
 * CSS marks the active link with one hairline underline rather than a pill.
 */
export function InspirationCategories({
  options,
}: {
  options: ReadonlyArray<{ value: InspirationCategoryFilter; label: string }>;
}) {
  return (
    <nav className="inspiration-categories" aria-label={inspirationCopy.categories.label}>
      <ul className="inspiration-categories__list">
        {options.map((option) => {
          const search: InspirationSearch =
            option.value === "all" ? {} : { category: option.value };
          return (
            <li key={option.value}>
              <Link
                to="/inspiration"
                search={search}
                replace
                activeOptions={{ exact: true }}
                className="inspiration-categories__link"
              >
                {option.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

import { ArrowLeftIcon } from "@phosphor-icons/react";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { PageContainer } from "~/components/ui/page-container";
import { inspirationCopy } from "~/config/copy-inspiration";
import { filterInspirationWebsites } from "~/features/inspiration/catalog";
import { INSPIRATION_FILTER_OPTIONS } from "~/features/inspiration/categories";
import { InspirationCategories } from "~/features/inspiration/components/inspiration-categories";
import { InspirationItem } from "~/features/inspiration/components/inspiration-item";
import { type InspirationSearch, isInspirationCategory } from "~/features/inspiration/types";
import { LandingFooter } from "~/features/landing/components/landing-footer";

/** Eagerly loaded thumbnails: the first three-item row on wide screens. */
const EAGER_COUNT = 3;

export const Route = createFileRoute("/_public/inspiration/")({
  validateSearch: (search: Record<string, unknown>): InspirationSearch =>
    isInspirationCategory(search.category) ? { category: search.category } : {},
  /* The router merges the raw search over the validated one, so an unknown
   * `?category=` value would reach the page and light no filter at all.
   * Canonicalize it to the unfiltered gallery instead. */
  beforeLoad: ({ location }) => {
    const raw = (location.search ?? {}) as Record<string, unknown>;
    if (raw.category !== undefined && !isInspirationCategory(raw.category)) {
      throw redirect({ to: "/inspiration", search: {}, replace: true });
    }
  },
  head: () => ({
    meta: [
      { title: inspirationCopy.meta.title },
      { name: "description", content: inspirationCopy.meta.description },
    ],
  }),
  component: InspirationPage,
});

function InspirationPage() {
  const { category } = Route.useSearch();
  const { session } = Route.useRouteContext();
  const websites = filterInspirationWebsites(category ?? "all");

  return (
    <>
      <section className="inspiration-page" aria-labelledby="inspiration-heading">
        <PageContainer width="wide">
          <header className="inspiration-page__intro">
            {session ? (
              <Link to="/scrape" className="inspiration-detail__back inspiration-page__back">
                <ArrowLeftIcon size={14} weight="bold" aria-hidden="true" />
                <span>{inspirationCopy.backToWorkspace}</span>
              </Link>
            ) : null}
            <h1 id="inspiration-heading" className="inspiration-page__title">
              {inspirationCopy.intro.heading}
            </h1>
            <p className="inspiration-page__lead">{inspirationCopy.intro.lead}</p>
          </header>

          <InspirationCategories options={INSPIRATION_FILTER_OPTIONS} />

          {/* Every category has references, so the grid is never empty and no
           * empty-state copy ships in the happy path. */}
          <ul className="inspiration-gallery">
            {websites.map((website, index) => (
              <InspirationItem key={website.slug} website={website} eager={index < EAGER_COUNT} />
            ))}
          </ul>
        </PageContainer>
      </section>
      <LandingFooter />
    </>
  );
}

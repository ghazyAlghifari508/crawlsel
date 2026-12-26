import { createFileRoute, notFound } from "@tanstack/react-router";
import { PageContainer } from "~/components/ui/page-container";
import { inspirationCopy } from "~/config/copy-inspiration";
import { loadWorkspaceBillingSnapshot } from "~/features/billing/services/server-fn";
import {
  getInspirationWebsite,
  getRelatedInspirationWebsites,
} from "~/features/inspiration/catalog";
import { InspirationDetailHeader } from "~/features/inspiration/components/inspiration-detail-header";
import { InspirationExtraction } from "~/features/inspiration/components/inspiration-extraction";
import { InspirationItem } from "~/features/inspiration/components/inspiration-item";
import { LandingFooter } from "~/features/landing/components/landing-footer";
import { loadWorkspaceModes } from "~/features/scrape/services/server/workspace";

/**
 * Public detail page for one curated reference. Viewing a reference never
 * creates a job and never charges credits: the embedded composer only carries
 * the URL and the chosen mode into the existing workspace flow.
 */
export const Route = createFileRoute("/_public/inspiration/$slug")({
  loader: async ({ params }) => {
    const website = getInspirationWebsite(params.slug);
    if (!website) {
      throw notFound();
    }
    const [modes, billing] = await Promise.all([
      loadWorkspaceModes(),
      loadWorkspaceBillingSnapshot(),
    ]);
    return { website, related: getRelatedInspirationWebsites(website), modes, billing };
  },
  head: ({ loaderData }) => {
    if (!loaderData) {
      return { meta: [{ title: inspirationCopy.meta.title }] };
    }
    const { website } = loaderData;
    return {
      meta: [
        { title: inspirationCopy.detail.metaTitle(website.name) },
        {
          name: "description",
          content: inspirationCopy.detail.metaDescription(website.name, website.domain),
        },
      ],
    };
  },
  component: InspirationDetailPage,
});

function InspirationDetailPage() {
  const { session } = Route.useRouteContext();
  const { website, related, modes, billing } = Route.useLoaderData();

  return (
    <>
      <article className="inspiration-detail" aria-labelledby="inspiration-detail-title">
        <InspirationDetailHeader website={website} showWorkspaceBack={session !== null} />

        <PageContainer width="wide">
          <figure className="inspiration-detail__preview">
            <img
              src={website.preview.src}
              alt={website.preview.alt}
              width={website.preview.width}
              height={website.preview.height}
              loading="eager"
              decoding="async"
              fetchPriority="high"
            />
          </figure>

          <InspirationExtraction
            website={website}
            modes={modes}
            billing={billing}
            authenticated={session !== null}
          />
        </PageContainer>

        {related.length > 0 ? (
          <PageContainer width="wide">
            <section className="inspiration-related" aria-labelledby="inspiration-related-title">
              <h2 id="inspiration-related-title" className="inspiration-related__title">
                {inspirationCopy.more}
              </h2>
              <ul className="inspiration-gallery inspiration-gallery--related">
                {related.map((entry) => (
                  <InspirationItem key={entry.slug} website={entry} eager />
                ))}
              </ul>
            </section>
          </PageContainer>
        ) : null}
      </article>
      <LandingFooter />
    </>
  );
}

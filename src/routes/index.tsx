import { createFileRoute } from "@tanstack/react-router";
import { PageContainer } from "~/components/ui/page-container";
import { copy } from "~/config/copy";
import { loadWorkspaceBillingSnapshot } from "~/features/billing/services/server-fn";
import { LandingFaq } from "~/features/landing/components/landing-faq";
import { LandingFooter } from "~/features/landing/components/landing-footer";
import { LandingHero } from "~/features/landing/components/landing-hero";
import { LandingPricing } from "~/features/landing/components/landing-pricing";
import { ModeIndex } from "~/features/landing/components/mode-index";
import { ResultShowcase } from "~/features/landing/components/result-showcase";
import { loadWorkspaceModes } from "~/features/scrape/services/server/workspace";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: copy.home.metaTitle },
      { name: "description", content: copy.home.metaDescription },
    ],
  }),
  loader: async () => {
    const [modes, billing] = await Promise.all([
      loadWorkspaceModes(),
      loadWorkspaceBillingSnapshot(),
    ]);
    return { modes, billing };
  },
  component: HomePage,
});

function HomePage() {
  const { session } = Route.useRouteContext();
  const { modes, billing } = Route.useLoaderData();
  const authenticated = session !== null;

  return (
    <>
      <LandingHero modes={modes} billing={billing} authenticated={authenticated} />

      <ModeIndex modes={modes} />

      <section className="landing-showcase-band" aria-labelledby="showcase-title">
        <PageContainer>
          <header className="landing-showcase-band__head">
            <h2 id="showcase-title" className="section-title">
              Results built for inspection.
            </h2>
            <p className="section-lead">
              Every extraction opens in a viewer made for its format: a source viewer for HTML, a
              document and inspector for DESIGN.md, a gallery for images, a sitemap and inventory
              for crawls.
            </p>
          </header>
          <ResultShowcase />
        </PageContainer>
      </section>

      <LandingFaq />
      <LandingPricing authenticated={authenticated} />
      <LandingFooter authenticated={authenticated} />
    </>
  );
}

import { createFileRoute } from "@tanstack/react-router";
import { PageContainer } from "~/components/ui/page-container";
import { copy } from "~/config/copy";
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
  loader: async () => ({ modes: await loadWorkspaceModes() }),
  component: HomePage,
});

function HomePage() {
  const { session } = Route.useRouteContext();
  const { modes } = Route.useLoaderData();
  const authenticated = session !== null;

  return (
    <>
      <section className="landing-hero" aria-labelledby="landing-title">
        <PageContainer>
          <div className="landing-hero__copy">
            <h1 id="landing-title" className="landing-hero__title">
              Extract what a website is actually made of.
            </h1>
            <p className="landing-hero__lead">
              Crawlsel captures a public page in a real browser and returns the artifact you asked
              for: HTML source, a measured DESIGN.md, the image set, or a map of the whole site.
              Inspect it, copy it, or export it.
            </p>
          </div>
          <LandingHero modes={modes} authenticated={authenticated} />
          <p className="landing-hero__note">
            Public HTTP(S) URLs only. Private, internal, and metadata addresses are rejected before
            a browser ever opens them.
          </p>
        </PageContainer>
      </section>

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

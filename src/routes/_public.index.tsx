import { createFileRoute } from "@tanstack/react-router";
import { copy } from "~/config/copy";
import { loadWorkspaceBillingSnapshot } from "~/features/billing/services/server-fn";
import { BuildYourOwn } from "~/features/landing/components/build-your-own";
import { FeatureShowcase } from "~/features/landing/components/feature-showcase";
import { FinalCta } from "~/features/landing/components/final-cta";
import { InspirationShowcase } from "~/features/landing/components/inspiration-showcase";
import { LandingFaq } from "~/features/landing/components/landing-faq";
import { LandingFooter } from "~/features/landing/components/landing-footer";
import { LandingHero } from "~/features/landing/components/landing-hero";
import { LandingPricing } from "~/features/landing/components/landing-pricing";
import { WorkflowComparison } from "~/features/landing/components/workflow-comparison";
import { loadWorkspaceModes } from "~/features/scrape/services/server/workspace";

export const Route = createFileRoute("/_public/")({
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
      <FeatureShowcase />
      <BuildYourOwn />
      <InspirationShowcase />
      <WorkflowComparison />
      <LandingPricing authenticated={authenticated} />
      <LandingFaq />
      <FinalCta authenticated={authenticated} />
      <LandingFooter />
    </>
  );
}

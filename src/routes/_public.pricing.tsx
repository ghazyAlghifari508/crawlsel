import { createFileRoute } from "@tanstack/react-router";
import { publicConfig } from "~/config/public";
import { PricingFaq } from "~/features/billing/components/pricing-faq";
import { PricingSection } from "~/features/billing/components/pricing-section";
import { loadPricingPageData } from "~/features/billing/services/server-fn";
import { LandingFooter } from "~/features/landing/components/landing-footer";

export const Route = createFileRoute("/_public/pricing")({
  preload: false,
  gcTime: 0,
  staleTime: 0,
  head: () => ({
    meta: [
      { title: `Pricing — ${publicConfig.appName}` },
      {
        name: "description",
        content: "Compare Free, Pro, and Max plans and extraction credit rules for Crawlsel.",
      },
    ],
  }),
  loader: async () => loadPricingPageData(),
  component: PricingPage,
});

function PricingPage() {
  const data = Route.useLoaderData();
  return (
    <>
      <PricingSection data={data} />
      <PricingFaq />
      <LandingFooter />
    </>
  );
}

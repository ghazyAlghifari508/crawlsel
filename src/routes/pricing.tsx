import { createFileRoute } from "@tanstack/react-router";
import { publicConfig } from "~/config/public";
import { PricingFaq } from "~/features/billing/components/pricing-faq";
import { PricingView } from "~/features/billing/components/pricing-view";
import { loadPricingPageData } from "~/features/billing/services/server-fn";

export const Route = createFileRoute("/pricing")({
  preload: false,
  gcTime: 0,
  staleTime: 0,
  head: () => ({
    meta: [
      { title: `Pricing — ${publicConfig.appName}` },
      {
        name: "description",
        content:
          "Compare Free, Pro, and Max monthly plans and extraction credit rules for Crawlsel.",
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
      <PricingView data={data} />
      <PricingFaq />
    </>
  );
}

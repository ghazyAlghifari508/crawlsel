import { createFileRoute, redirect } from "@tanstack/react-router";
import { BrandLoading } from "~/components/brand/brand-loading";
import { AppShellError } from "~/components/shell/app-shell";
import { DEFAULT_SIGN_IN_PATH, resolveAuthGuard } from "~/features/auth/guards";
import { BillingView } from "~/features/billing/components/billing-view";
import { billingOrderSearch } from "~/features/billing/pagination";
import { loadAccountBillingData } from "~/features/billing/services/server-fn";

export const Route = createFileRoute("/_app/billing")({
  preload: false,
  gcTime: 0,
  staleTime: 0,
  validateSearch: billingOrderSearch,
  loaderDeps: ({ search }) => ({ order: search.order }),
  loader: async ({ deps, location }) => {
    const data = await loadAccountBillingData({ data: deps });
    if (!data) {
      const guard = resolveAuthGuard(null, {
        nextPath: `${location.pathname}${location.searchStr}`,
        signInPath: DEFAULT_SIGN_IN_PATH,
      });
      throw redirect({ href: guard.status === "redirect" ? guard.to : DEFAULT_SIGN_IN_PATH });
    }
    return data;
  },
  head: () => ({ meta: [{ title: "Billing | Crawlsel" }] }),
  pendingComponent: () => <BrandLoading label="Loading billing…" />,
  errorComponent: ({ reset }) => <AppShellError onRetry={reset} />,
  component: BillingPage,
});

function BillingPage() {
  const data = Route.useLoaderData();
  const { session } = Route.useRouteContext();
  const { order } = Route.useSearch();
  return <BillingView key={session.id} data={data} returnedOrderId={order} />;
}

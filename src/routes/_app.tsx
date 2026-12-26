import { createFileRoute, Outlet } from "@tanstack/react-router";
import { AppShell, AppShellError, AppShellPending } from "~/components/shell/app-shell";
import { loadWorkspaceBillingSnapshot } from "~/features/billing/services/server-fn";
import { loadRecentExtractions } from "~/features/scrape/services/server/loaders";

export const Route = createFileRoute("/_app")({
  preload: false,
  gcTime: 0,
  staleTime: 60_000,
  loader: async () => {
    const [billing, recent] = await Promise.all([
      loadWorkspaceBillingSnapshot(),
      loadRecentExtractions(),
    ]);
    return { billing, recent };
  },
  pendingComponent: AppShellPending,
  errorComponent: ({ reset }) => <AppShellError onRetry={reset} />,
  component: AppLayout,
});

function AppLayout() {
  const { session } = Route.useRouteContext();
  const { billing, recent } = Route.useLoaderData();
  return (
    <AppShell session={session} billing={billing} recent={recent}>
      <Outlet />
    </AppShell>
  );
}

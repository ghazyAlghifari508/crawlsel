import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { AppShell, AppShellError, AppShellPending } from "~/components/shell/app-shell";
import { DEFAULT_SIGN_IN_PATH, resolveAuthGuard } from "~/features/auth/guards";
import { loadWorkspaceBillingSnapshot } from "~/features/billing/services/server-fn";
import { loadRecentExtractions } from "~/features/scrape/services/server/loaders";

export const Route = createFileRoute("/_app")({
  preload: false,
  gcTime: 0,
  staleTime: 0,
  beforeLoad: ({ context, location }) => {
    const guard = resolveAuthGuard(context.session, {
      nextPath: `${location.pathname}${location.searchStr}`,
      signInPath: DEFAULT_SIGN_IN_PATH,
    });
    if (guard.status === "redirect") {
      throw redirect({ href: guard.to });
    }
    return { session: guard.user };
  },
  loader: async ({ location }) => {
    const [billing, recent] = await Promise.all([
      loadWorkspaceBillingSnapshot(),
      loadRecentExtractions(),
    ]);
    if (recent.kind === "unauthenticated") {
      const guard = resolveAuthGuard(null, {
        nextPath: `${location.pathname}${location.searchStr}`,
        signInPath: DEFAULT_SIGN_IN_PATH,
      });
      throw redirect({ href: guard.status === "redirect" ? guard.to : DEFAULT_SIGN_IN_PATH });
    }
    return { billing, recent: recent.items };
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

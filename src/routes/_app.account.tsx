import { createFileRoute, Link, redirect, useRouter } from "@tanstack/react-router";
import { copy } from "~/config/copy";
import { AccountView } from "~/features/auth/components/account-view";
import { DEFAULT_SIGN_IN_PATH, resolveAuthGuard } from "~/features/auth/guards";
import { loadAccountSummary } from "~/features/auth/session-fn";
import { loadAccountBillingData } from "~/features/billing/services/server-fn";
import { Notice } from "~/features/scrape/components/shared/notice";

export const Route = createFileRoute("/_app/account")({
  preload: false,
  gcTime: 0,
  staleTime: 0,
  validateSearch: (search: Record<string, unknown>): { order?: string } =>
    typeof search.order === "string" && search.order.trim().length > 0
      ? { order: search.order.trim() }
      : {},
  loader: async ({ location }) => {
    const [accountResult, billingData] = await Promise.all([
      loadAccountSummary(),
      loadAccountBillingData(),
    ]);
    if (accountResult.kind === "unauthenticated") {
      const guard = resolveAuthGuard(null, {
        nextPath: `${location.pathname}${location.searchStr}`,
        signInPath: DEFAULT_SIGN_IN_PATH,
      });
      throw redirect({ href: guard.status === "redirect" ? guard.to : DEFAULT_SIGN_IN_PATH });
    }
    return { account: accountResult.account, billingData };
  },
  head: () => ({
    meta: [
      { title: copy.auth.account.metaTitle },
      { name: "description", content: copy.auth.account.metaDescription },
    ],
  }),
  pendingComponent: AccountPending,
  errorComponent: ({ reset }) => <AccountError onRetry={reset} />,
  component: AccountPage,
});

function AccountPage() {
  const { order } = Route.useSearch();
  const { account, billingData } = Route.useLoaderData();
  return (
    <AccountView account={account} billingData={billingData} highlightOrderId={order ?? null} />
  );
}

function AccountPending() {
  return (
    <div className="route-state" role="status" aria-live="polite">
      <Notice>{copy.auth.account.loading}</Notice>
    </div>
  );
}

function AccountError({ onRetry }: { onRetry: () => void }) {
  const router = useRouter();
  return (
    <div className="route-state">
      <Notice tone="error" title={copy.auth.account.loadErrorTitle}>
        {copy.auth.account.loadErrorBody}
      </Notice>
      <div className="route-state__actions">
        <button
          type="button"
          className="button-secondary"
          onClick={() => {
            onRetry();
            void router.invalidate();
          }}
        >
          {copy.auth.account.retry}
        </button>
        <Link to="/scrape" className="button-ghost">
          {copy.auth.signIn.backToWorkspace}
        </Link>
      </div>
    </div>
  );
}

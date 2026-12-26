import { createFileRoute, Link, redirect, useRouter } from "@tanstack/react-router";
import { PageContainer } from "~/components/ui/page-container";
import { copy } from "~/config/copy";
import { AccountView } from "~/features/auth/components/account-view";
import { DEFAULT_SIGN_IN_PATH, resolveAuthGuard } from "~/features/auth/guards";
import { loadAccountSummary } from "~/features/auth/session-fn";
import { loadAccountBillingData } from "~/features/billing/services/server-fn";
import { Notice } from "~/features/scrape/components/shared/notice";
import { SignInNotice } from "~/features/scrape/components/shared/sign-in-notice";

export const Route = createFileRoute("/_app/account")({
  preload: false,
  gcTime: 0,
  staleTime: 0,
  validateSearch: (search: Record<string, unknown>): { order?: string } =>
    typeof search.order === "string" && search.order.trim().length > 0
      ? { order: search.order.trim() }
      : {},
  beforeLoad: ({ context }) => {
    const guard = resolveAuthGuard(context.session, {
      nextPath: "/account",
      signInPath: DEFAULT_SIGN_IN_PATH,
    });
    if (guard.status === "redirect") {
      throw redirect({ href: guard.to });
    }
  },
  loader: async () => {
    const [accountResult, billingData] = await Promise.all([
      loadAccountSummary(),
      loadAccountBillingData(),
    ]);
    return { accountResult, billingData };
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
  const { accountResult, billingData } = Route.useLoaderData();
  if (accountResult.kind === "unauthenticated") {
    return (
      <PageContainer>
        <div className="route-state">
          <SignInNotice nextPath="/account" reason="expired" />
        </div>
      </PageContainer>
    );
  }
  return (
    <AccountView
      account={accountResult.account}
      billingData={billingData}
      highlightOrderId={order ?? null}
    />
  );
}

function AccountPending() {
  return (
    <PageContainer>
      <div className="route-state" role="status" aria-live="polite">
        <Notice>{copy.auth.account.loading}</Notice>
      </div>
    </PageContainer>
  );
}

function AccountError({ onRetry }: { onRetry: () => void }) {
  const router = useRouter();
  return (
    <PageContainer>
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
    </PageContainer>
  );
}

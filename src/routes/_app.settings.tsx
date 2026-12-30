import {
  createFileRoute,
  Link,
  redirect,
  useLocation,
  useNavigate,
  useRouter,
} from "@tanstack/react-router";
import { useEffect } from "react";
import { BrandLoading } from "~/components/brand/brand-loading";
import { copy } from "~/config/copy";
import { AccountView } from "~/features/auth/components/account-view";
import { DEFAULT_SIGN_IN_PATH, resolveAuthGuard } from "~/features/auth/guards";
import { loadAccountSummary } from "~/features/auth/session-fn";
import { Notice } from "~/features/scrape/components/shared/notice";

export const Route = createFileRoute("/_app/settings")({
  preload: false,
  gcTime: 0,
  staleTime: 0,
  beforeLoad: ({ location }) => {
    if (location.hash === "billing") throw redirect({ to: "/billing", replace: true });
  },
  loader: async ({ location }) => {
    const accountResult = await loadAccountSummary();
    if (accountResult.kind === "unauthenticated") {
      const guard = resolveAuthGuard(null, {
        nextPath: `${location.pathname}${location.searchStr}`,
        signInPath: DEFAULT_SIGN_IN_PATH,
      });
      throw redirect({ href: guard.status === "redirect" ? guard.to : DEFAULT_SIGN_IN_PATH });
    }
    return { account: accountResult.account };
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
  const { account } = Route.useLoaderData();
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    if (location.hash === "billing") void navigate({ to: "/billing", replace: true });
  }, [location.hash, navigate]);
  return <AccountView account={account} />;
}

function AccountPending() {
  return <BrandLoading label={copy.auth.account.loading} />;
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

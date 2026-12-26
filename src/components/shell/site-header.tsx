import { Link, useLocation, useNavigate, useRouter } from "@tanstack/react-router";
import { BrandLogo } from "~/components/brand/brand-logo";
import { AccountMenu } from "~/components/shell/account-menu";
import { PageContainer } from "~/components/ui/page-container";
import { copy } from "~/config/copy";
import { publicConfig } from "~/config/public";
import { type AuthActionResult, signOutAccount } from "~/features/auth/client";
import { buildSignInSearch } from "~/features/auth/guards";
import type { SessionIdentity } from "~/features/auth/types";

export interface SiteHeaderProps {
  session: SessionIdentity | null;
  onSignOut?: () => Promise<AuthActionResult>;
}

export function SiteHeader({ session, onSignOut }: SiteHeaderProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const router = useRouter();
  const currentPath = `${location.pathname}${location.searchStr}`;
  const signInSearch = buildSignInSearch(currentPath);

  async function handleSignOut(): Promise<AuthActionResult> {
    if (onSignOut) {
      return onSignOut();
    }
    const result = await signOutAccount();
    if (!result.ok) {
      return result;
    }
    router.clearCache();
    await router.invalidate();
    if (location.pathname !== "/" && location.pathname !== "/scrape") {
      await navigate({ to: "/" });
    }
    return result;
  }

  return (
    <header className="site-header">
      {/* All pages share the landing page's wide header boundary. */}
      <PageContainer width="wide">
        <div className="site-header__inner">
          <Link
            to="/"
            className="brand site-header__brand"
            aria-label={`${publicConfig.appName} home`}
          >
            <BrandLogo size={24} showWordmark />
          </Link>
          <nav aria-label={copy.navigation.label} className="site-header__nav">
            {/* UI-17: the public bar advertises the public product surfaces only.
             * The workspace keeps its routes, guard and post-login redirect and
             * stays reachable from the composer, the account menu and History. */}
            <ul className="nav-list">
              <li>
                <Link to="/inspiration" className="nav-link">
                  {copy.navigation.inspiration}
                </Link>
              </li>
              <li>
                <Link to="/pricing" className="nav-link">
                  {copy.navigation.pricing}
                </Link>
              </li>
              {session ? (
                <li>
                  <Link to="/scrape/history" className="nav-link">
                    {copy.navigation.history}
                  </Link>
                </li>
              ) : null}
            </ul>
          </nav>
          <div className="site-header__account">
            {session ? (
              <AccountMenu session={session} onSignOut={handleSignOut} />
            ) : (
              <Link to="/sign-in" search={signInSearch} className="button-primary button--small">
                {copy.navigation.signIn}
              </Link>
            )}
          </div>
        </div>
      </PageContainer>
    </header>
  );
}

import { Link, useLocation } from "@tanstack/react-router";
import { BrandLogo } from "~/components/brand/brand-logo";
import { PageContainer } from "~/components/ui/page-container";
import { copy } from "~/config/copy";
import { publicConfig } from "~/config/public";
import { buildSignInSearch } from "~/features/auth/guards";
import type { SessionIdentity } from "~/features/auth/types";

export interface SiteHeaderProps {
  session: SessionIdentity | null;
}

export function SiteHeader({ session }: SiteHeaderProps) {
  const location = useLocation();
  const currentPath = `${location.pathname}${location.searchStr}`;
  const signInSearch = buildSignInSearch(currentPath);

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
            <ul className="nav-list">
              <li>
                <Link to="/inspiration" className="nav-link">
                  {copy.navigation.inspiration}
                </Link>
              </li>
              <li>
                <Link to="/templates" className="nav-link">
                  {copy.navigation.templates}
                </Link>
              </li>
              <li>
                <Link to="/pricing" className="nav-link">
                  {copy.navigation.pricing}
                </Link>
              </li>
            </ul>
          </nav>
          <div className="site-header__account">
            {session ? (
              <Link to="/scrape" className="button-primary button--small">
                {copy.navigation.workspace}
              </Link>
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

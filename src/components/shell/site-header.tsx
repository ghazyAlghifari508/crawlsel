import { ScanIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { PageContainer } from "~/components/ui/page-container";
import { copy } from "~/config/copy";
import { publicConfig } from "~/config/public";

export function SiteHeader() {
  return (
    <header className="site-header">
      <PageContainer>
        <div className="site-header__inner">
          <Link to="/" className="brand" aria-label={`${publicConfig.appName} home`}>
            <ScanIcon size={18} weight="bold" className="brand__mark" aria-hidden="true" />
            <span>{publicConfig.appName}</span>
          </Link>
          <nav aria-label={copy.navigation.label}>
            <ul className="nav-list">
              <li>
                <Link to="/scrape" className="nav-link">
                  {copy.navigation.workspace}
                </Link>
              </li>
            </ul>
          </nav>
        </div>
      </PageContainer>
    </header>
  );
}

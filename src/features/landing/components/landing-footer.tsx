import { Link } from "@tanstack/react-router";
import { BrandMark } from "~/components/brand/brand-mark";
import { PageContainer } from "~/components/ui/page-container";
import { publicConfig } from "~/config/public";

/** Footer with only real destinations: no placeholder docs, socials or legal pages. */
export function LandingFooter({ authenticated }: { authenticated: boolean }) {
  return (
    <footer className="landing-footer">
      <PageContainer>
        <div className="landing-footer__grid">
          <div className="landing-footer__brand">
            <Link to="/" className="brand" aria-label={`${publicConfig.appName} home`}>
              <BrandMark size={20} />
              <span>{publicConfig.appName}</span>
            </Link>
            <p className="landing-footer__line">
              Website extraction for developers and designers. Public HTTP(S) targets only.
            </p>
          </div>
          <nav aria-label="Product" className="landing-footer__nav">
            <p className="landing-footer__heading">Product</p>
            <ul>
              <li>
                <Link to="/scrape">Workspace</Link>
              </li>
              <li>
                <Link to="/pricing">Pricing</Link>
              </li>
            </ul>
          </nav>
          <nav aria-label="Account" className="landing-footer__nav">
            <p className="landing-footer__heading">Account</p>
            <ul>
              {authenticated ? (
                <>
                  <li>
                    <Link to="/scrape/history">Extraction history</Link>
                  </li>
                  <li>
                    <Link to="/account">Account and billing</Link>
                  </li>
                </>
              ) : (
                <li>
                  <Link to="/sign-in">Sign in</Link>
                </li>
              )}
            </ul>
          </nav>
        </div>
        <div className="landing-footer__base">
          <p>© {new Date().getFullYear()} Crawlsel</p>
          <p>Built for inspectable artifacts, not black-box output.</p>
        </div>
      </PageContainer>
    </footer>
  );
}

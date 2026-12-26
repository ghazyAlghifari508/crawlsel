import { Link } from "@tanstack/react-router";
import { BrandLogo } from "~/components/brand/brand-logo";
import { NotFoundIllustration } from "~/components/brand/not-found-illustration";
import { copy } from "~/config/copy";
import { publicConfig } from "~/config/public";

/**
 * Standalone 404 document: minimal brand anchor and one centered recovery
 * action. It intentionally omits the public marketing header and footer.
 */
export function NotFoundView() {
  return (
    <main id="main-content" tabIndex={-1} className="error-shell">
      <header className="error-shell__top">
        <Link
          to="/"
          className="brand error-shell__brand"
          aria-label={`${publicConfig.appName} home`}
        >
          <BrandLogo size={24} showWordmark />
        </Link>
      </header>

      <section className="error-shell__center" aria-labelledby="not-found-title">
        <NotFoundIllustration />
        <div className="error-shell__copy">
          <h1 id="not-found-title" className="error-shell__title">
            {copy.notFound.title}
          </h1>
          <p className="error-shell__body">{copy.notFound.description}</p>
        </div>
        <Link to="/" className="button-primary error-shell__action">
          {copy.notFound.home}
        </Link>
      </section>

      <div className="error-shell__bottom" aria-hidden="true" />
    </main>
  );
}

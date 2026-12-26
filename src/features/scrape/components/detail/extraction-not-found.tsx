import { Link } from "@tanstack/react-router";
import { copy } from "~/config/copy";

/**
 * Owner-scoped missing extraction state. The same copy is used for a foreign
 * or nonexistent id so another tenant's records are never disclosed.
 */
export function ExtractionNotFound() {
  return (
    <section className="app-state" aria-labelledby="extraction-not-found-title">
      <h1 id="extraction-not-found-title" className="app-state__title">
        {copy.detail.notFoundTitle}
      </h1>
      <p className="app-state__body">{copy.detail.notFoundBody}</p>
      <div className="route-state__actions">
        <Link to="/scrape/history" className="button-secondary">
          {copy.detail.backToHistory}
        </Link>
        <Link to="/scrape" className="button-primary">
          {copy.detail.backToWorkspace}
        </Link>
      </div>
    </section>
  );
}

import { ArrowSquareOutIcon, GlobeIcon } from "@phosphor-icons/react";
import { copy } from "~/config/copy";
import type { ScrapeStatusSnapshot } from "~/features/scrape/types/detail";

type ResultHeaderDetail = Pick<ScrapeStatusSnapshot, "domain" | "sourceUrl" | "title">;

function normalizedHostname(domain: string, sourceUrl: string): string {
  const stored = domain.trim().toLowerCase();
  if (stored.length > 0) return stored;
  try {
    return new URL(sourceUrl).hostname.toLowerCase();
  } catch {
    return sourceUrl;
  }
}

/** Compact shared extraction header used above every mode-specific result. */
export function ResultHeader({ detail }: { detail: ResultHeaderDetail }) {
  const title = detail.title?.trim() || normalizedHostname(detail.domain, detail.sourceUrl);

  return (
    <header className="result-header">
      {/* No favicon artifact is persisted and the app CSP only allows same-origin images. */}
      <span className="result-header__icon" aria-hidden="true">
        <GlobeIcon size={18} weight="regular" />
      </span>
      <div className="result-header__identity">
        <h1 className="result-header__title">{title}</h1>
        <a
          href={detail.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="result-header__source"
          title={detail.sourceUrl}
        >
          <span className="result-header__source-url">{detail.sourceUrl}</span>
          <ArrowSquareOutIcon
            size={13}
            weight="regular"
            aria-hidden="true"
            className="result-header__source-icon"
          />
          <span className="visually-hidden"> ({copy.detail.opensInNewTab})</span>
        </a>
      </div>
    </header>
  );
}

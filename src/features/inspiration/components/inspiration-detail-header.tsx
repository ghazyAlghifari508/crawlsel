import { ArrowLeftIcon, ArrowUpRightIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { PageContainer } from "~/components/ui/page-container";
import { inspirationCopy } from "~/config/copy-inspiration";
import { inspirationCategoryLabel } from "../categories";
import type { InspirationWebsite } from "../types";

/**
 * Compact detail header: back link, website name, source domain, category and a
 * single external action. No ratings, counters, badges or sharing controls.
 */
export function InspirationDetailHeader({
  website,
  showWorkspaceBack = false,
}: {
  website: InspirationWebsite;
  showWorkspaceBack?: boolean;
}) {
  return (
    <PageContainer width="wide">
      <div className="inspiration-detail__header">
        <div className="inspiration-detail__back-links">
          <Link to="/inspiration" className="inspiration-detail__back">
            <ArrowLeftIcon size={14} weight="bold" aria-hidden="true" />
            <span>{inspirationCopy.back}</span>
          </Link>
          {showWorkspaceBack ? (
            <Link to="/scrape" className="inspiration-detail__back">
              <ArrowLeftIcon size={14} weight="bold" aria-hidden="true" />
              <span>{inspirationCopy.backToWorkspace}</span>
            </Link>
          ) : null}
        </div>

        <div className="inspiration-detail__identity">
          <div className="inspiration-detail__titles">
            <h1 className="inspiration-detail__title">{website.name}</h1>
            <p className="inspiration-detail__source">
              <span>{website.domain}</span>
              <span aria-hidden="true" className="inspiration-detail__separator">
                ·
              </span>
              <span>{inspirationCategoryLabel(website.category)}</span>
            </p>
          </div>
          <a
            href={website.url}
            target="_blank"
            rel="noopener noreferrer external"
            className="button-secondary inspiration-detail__visit"
          >
            <span>{inspirationCopy.visit}</span>
            <ArrowUpRightIcon size={14} weight="bold" aria-hidden="true" />
            <span className="visually-hidden"> (opens in a new tab)</span>
          </a>
        </div>
      </div>
    </PageContainer>
  );
}

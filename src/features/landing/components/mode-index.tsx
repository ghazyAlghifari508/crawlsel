import { ArrowUpRightIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { PageContainer } from "~/components/ui/page-container";
import { extractionCostLabel } from "~/features/billing/cost-labels";
import { ModeIcon } from "~/features/scrape/components/shared/mode-icon";
import type { ScrapeModeInfo } from "~/features/scrape/types/modes";
import { SCRAPE_MODE_ORDER } from "~/features/scrape/types/modes";
import { LANDING_MODE_STORIES } from "../content";

/** What each extraction mode delivers, grounded in the implemented viewers. */
export function ModeIndex({ modes }: { modes: readonly ScrapeModeInfo[] }) {
  const ordered = [...LANDING_MODE_STORIES].sort(
    (a, b) => SCRAPE_MODE_ORDER.indexOf(a.mode) - SCRAPE_MODE_ORDER.indexOf(b.mode),
  );
  return (
    <section className="mode-index" aria-labelledby="mode-index-title">
      <PageContainer>
        <header className="mode-index__head">
          <h2 id="mode-index-title" className="section-title">
            One workspace, four extraction modes.
          </h2>
          <p className="section-lead">
            Each mode has its own configuration and its own result interface. Pick the artifact you
            need; the workspace keeps the rest out of the way.
          </p>
        </header>
        <div className="mode-index__grid">
          {ordered.map((story) => {
            const info = modes.find((entry) => entry.mode === story.mode);
            return (
              <article key={story.mode} className="mode-entry">
                <div className="mode-entry__top">
                  <span className="mode-entry__icon">
                    <ModeIcon mode={story.mode} size={18} />
                  </span>
                  <h3 className="mode-entry__title">{info?.label ?? story.mode}</h3>
                  <Link
                    to="/scrape"
                    search={{ mode: story.mode }}
                    className="mode-entry__action"
                    aria-label={`Open ${info?.label ?? story.mode} in the workspace`}
                  >
                    Open
                    <ArrowUpRightIcon size={14} weight="bold" aria-hidden="true" />
                  </Link>
                </div>
                <p className="mode-entry__description">{info?.description}</p>
                <dl className="mode-entry__facts">
                  <div>
                    <dt>Output</dt>
                    <dd>{story.artifact}</dd>
                  </div>
                  <div>
                    <dt>Cost</dt>
                    <dd>{extractionCostLabel(story.mode)}</dd>
                  </div>
                </dl>
                <ul className="mode-entry__capabilities">
                  {story.capabilities.map((capability) => (
                    <li key={capability}>{capability}</li>
                  ))}
                </ul>
              </article>
            );
          })}
        </div>
      </PageContainer>
    </section>
  );
}

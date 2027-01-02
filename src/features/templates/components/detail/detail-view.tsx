import { ArrowLeftIcon, CaretLeftIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { templatesCopy } from "~/config/copy-templates";
import type { TemplateDetail } from "~/features/templates/types/detail";
import { TemplateSourceToolbar } from "./source-toolbar";
import { TemplateSourceViewer } from "./source-viewer";
import { TemplateVisualDocumentation } from "./visual-documentation";

type DetailView = "docs" | "source";
const DETAIL_VIEWS: readonly DetailView[] = ["docs", "source"];

function useIsSplitLayout(): boolean {
  const [split, setSplit] = useState(true);
  useEffect(() => {
    const query = window.matchMedia?.("(min-width: 1024px)");
    if (!query) return;
    const update = () => setSplit(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return split;
}

/**
 * DESIGN.md template detail: visual documentation on the left, original
 * Markdown on the right. Desktop uses two independent scroll regions under a
 * viewport-sized frame; narrower layouts switch to one panel at a time while
 * preserving each panel's scroll offset.
 */
export function TemplateDetailView({ detail }: { detail: TemplateDetail }) {
  const labels = templatesCopy.detail;
  const presentation = detail.type === "design_md" ? detail.presentation : null;
  const source = detail.source;
  const markdown = source?.content ?? null;
  const split = useIsSplitLayout();
  const [mobileView, setMobileView] = useState<DetailView>("docs");

  const scrollPositions = useRef<Record<DetailView, number>>({ docs: 0, source: 0 });

  const selectView = useCallback(
    (next: DetailView) => {
      // Single-panel layouts scroll the document, not the panel, so remember
      // where the reader was before swapping the visible region.
      if (!split) scrollPositions.current[mobileView] = window.scrollY;
      setMobileView(next);
    },
    [mobileView, split],
  );

  useLayoutEffect(() => {
    if (split) return;
    window.scrollTo({ top: scrollPositions.current[mobileView] });
  }, [mobileView, split]);

  // The route keys this component by slug, so copy mode, source windowing and
  // scroll offsets all start fresh when another template is opened.
  const sourcePanel =
    source && markdown !== null ? (
      <TemplateSourceViewer markdown={markdown} />
    ) : (
      <p className="tpl-source__unavailable">
        {source ? labels.sourceDownloadOnly : labels.sourceUnavailable}
      </p>
    );

  const sourceRegion = (
    <section
      className="tpl-detail__panel tpl-detail__panel--source"
      data-tpl-panel="source"
      aria-label={labels.sourceRegionLabel}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: independent scroll regions must be keyboard-scrollable.
      tabIndex={0}
    >
      {source ? (
        <TemplateSourceToolbar
          templateName={detail.name}
          fileName={source.fileName}
          markdown={markdown}
          downloadUrl={source.downloadUrl}
        />
      ) : null}
      <div className="tpl-source__body">{sourcePanel}</div>
    </section>
  );

  const docsRegion = (
    <section
      className="tpl-detail__panel tpl-detail__panel--docs"
      data-tpl-panel="docs"
      aria-label={labels.visualDocumentationLabel}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: independent scroll regions must be keyboard-scrollable.
      tabIndex={0}
    >
      <div className="tpl-detail__docs-inner">
        <TemplateVisualDocumentation detail={detail} presentation={presentation} />
      </div>
    </section>
  );

  return (
    <div className="tpl-detail" data-layout={split ? "split" : "single"}>
      <div className="tpl-detail__chrome">
        <nav aria-label={labels.breadcrumbLabel} className="tpl-detail__breadcrumb">
          <Link to="/templates" className="tpl-detail__crumb-link">
            <ArrowLeftIcon size={13} weight="bold" aria-hidden="true" />
            <span>Templates</span>
          </Link>
          <CaretLeftIcon
            size={11}
            weight="bold"
            aria-hidden="true"
            className="tpl-detail__crumb-sep"
          />
          <span className="tpl-detail__crumb-current" aria-current="page">
            {detail.name}
          </span>
        </nav>
      </div>

      {!split ? (
        <div className="tpl-detail__switcher" role="tablist" aria-label={labels.viewSwitcherLabel}>
          {DETAIL_VIEWS.map((view) => (
            <button
              key={view}
              type="button"
              role="tab"
              id={`tpl-view-${view}-tab`}
              aria-selected={mobileView === view}
              aria-controls={`tpl-view-${view}-panel`}
              tabIndex={mobileView === view ? 0 : -1}
              className="tpl-detail__switch"
              onClick={() => selectView(view)}
              onKeyDown={(event) => {
                if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
                event.preventDefault();
                const next = mobileView === "docs" ? "source" : "docs";
                selectView(next);
                document.getElementById(`tpl-view-${next}-tab`)?.focus();
              }}
            >
              {view === "docs" ? labels.documentationTab : labels.sourceTab}
            </button>
          ))}
        </div>
      ) : null}

      {split ? (
        <div className="tpl-detail__split">
          {docsRegion}
          {sourceRegion}
        </div>
      ) : (
        <div className="tpl-detail__single">
          <div
            id="tpl-view-docs-panel"
            role="tabpanel"
            aria-labelledby="tpl-view-docs-tab"
            hidden={mobileView !== "docs"}
            className="tpl-detail__single-panel"
          >
            {mobileView === "docs" ? docsRegion : null}
          </div>
          <div
            id="tpl-view-source-panel"
            role="tabpanel"
            aria-labelledby="tpl-view-source-tab"
            hidden={mobileView !== "source"}
            className="tpl-detail__single-panel"
          >
            {mobileView === "source" ? sourceRegion : null}
          </div>
        </div>
      )}
    </div>
  );
}

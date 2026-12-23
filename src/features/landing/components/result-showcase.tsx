import { CheckIcon, CopyIcon, DownloadSimpleIcon } from "@phosphor-icons/react";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { nextTabTarget } from "~/components/ui/tab-navigation";
import { DesignMarkdownView } from "~/features/scrape/components/results/design/design-markdown-view";
import { HtmlSourcePanel } from "~/features/scrape/components/results/html/html-source-panel";
import { copyText, downloadTextFile } from "~/features/scrape/utils/design/file-actions";
import { SAMPLE_DESIGN_MD, SAMPLE_HTML } from "../content";

type ShowcaseTab = "design" | "html";

const TABS: ReadonlyArray<{ key: ShowcaseTab; label: string; filename: string; mime: string }> = [
  { key: "design", label: "DESIGN.md", filename: "DESIGN.md", mime: "text/markdown;charset=utf-8" },
  { key: "html", label: "HTML source", filename: "sample.html", mime: "text/html;charset=utf-8" },
];

const TAB_ORDER = TABS.map((tab) => tab.key);

/**
 * Two real result viewers over example documents: the canonical Markdown
 * renderer and the bounded HTML source viewer, with working copy/download.
 */
export function ResultShowcase() {
  const [activeTab, setActiveTab] = useState<ShowcaseTab>("design");
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tabRefs = useRef(new Map<ShowcaseTab, HTMLButtonElement>());

  useEffect(
    () => () => {
      clearTimeout(copiedTimer.current ?? undefined);
    },
    [],
  );

  const tab = TABS.find((entry) => entry.key === activeTab) ?? TABS[0];
  const content = activeTab === "design" ? SAMPLE_DESIGN_MD : SAMPLE_HTML;

  function selectTab(next: ShowcaseTab) {
    setActiveTab(next);
    setNotice(null);
  }

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const next = nextTabTarget(event.key, TAB_ORDER, activeTab);
    if (!next) return;
    event.preventDefault();
    selectTab(next);
    tabRefs.current.get(next)?.focus();
  }

  async function handleCopy() {
    setNotice(null);
    const ok = await copyText(content);
    if (!ok) {
      setNotice("Copy failed. Clipboard access may be blocked.");
      return;
    }
    setCopied(true);
    clearTimeout(copiedTimer.current ?? undefined);
    copiedTimer.current = setTimeout(() => setCopied(false), 2000);
  }

  function handleDownload() {
    setNotice(null);
    try {
      downloadTextFile(tab.filename, content, tab.mime);
    } catch {
      setNotice("The download could not start.");
    }
  }

  return (
    <div className="showcase">
      <div className="showcase__toolbar">
        <div role="tablist" aria-label="Result viewer example" className="showcase__tabs">
          {TABS.map((entry) => (
            <button
              key={entry.key}
              ref={(element) => {
                if (element) tabRefs.current.set(entry.key, element);
              }}
              id={`showcase-${entry.key}-tab`}
              type="button"
              role="tab"
              aria-selected={activeTab === entry.key}
              aria-controls={`showcase-${entry.key}-panel`}
              tabIndex={activeTab === entry.key ? 0 : -1}
              className="showcase__tab"
              onClick={() => selectTab(entry.key)}
              onKeyDown={onTabKeyDown}
            >
              {entry.label}
            </button>
          ))}
        </div>
        <div className="showcase__actions">
          <button
            type="button"
            className="result-icon-button"
            onClick={() => void handleCopy()}
            aria-label={copied ? "Copied" : `Copy ${tab.label}`}
            title={copied ? "Copied" : `Copy ${tab.label}`}
          >
            {copied ? (
              <CheckIcon size={16} weight="bold" aria-hidden="true" />
            ) : (
              <CopyIcon size={16} weight="regular" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            className="result-icon-button"
            onClick={handleDownload}
            aria-label={`Download ${tab.label}`}
            title={`Download ${tab.label}`}
          >
            <DownloadSimpleIcon size={16} weight="regular" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="showcase__viewport">
        {activeTab === "design" ? (
          <div
            key="design"
            id="showcase-design-panel"
            role="tabpanel"
            aria-labelledby="showcase-design-tab"
            className="showcase__panel"
          >
            <DesignMarkdownView markdown={SAMPLE_DESIGN_MD} />
          </div>
        ) : (
          <div
            key="html"
            id="showcase-html-panel"
            role="tabpanel"
            aria-labelledby="showcase-html-tab"
            className="showcase__panel"
          >
            <HtmlSourcePanel
              sourceState="ready"
              sourceHtml={SAMPLE_HTML}
              sourceError={null}
              onRetry={() => undefined}
            />
          </div>
        )}
      </div>

      <div className="showcase__foot">
        <p className="showcase__caption">
          {activeTab === "design"
            ? "Example DESIGN.md describing this interface, rendered by the product viewer."
            : "Source viewer example: bounded rendering with line numbers and syntax tokens."}
        </p>
        {notice ? (
          <p className="showcase__notice" role="alert">
            {notice}
          </p>
        ) : null}
      </div>
    </div>
  );
}

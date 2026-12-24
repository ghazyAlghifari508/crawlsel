import { LinkSimpleIcon } from "@phosphor-icons/react";
import { useNavigate } from "@tanstack/react-router";
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type SubmitEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { nextTabTarget } from "~/components/ui/tab-navigation";
import { buildSignInSearch } from "~/features/auth/guards";
import { EXTRACTION_CREDIT_COSTS, getPlanDefinition } from "~/features/billing/catalog";
import type { WorkspaceBillingSnapshot } from "~/features/billing/types";
import { ModeIcon } from "~/features/scrape/components/shared/mode-icon";
import { ADVANCED_PARAMETER_GROUPS } from "~/features/scrape/services/workspace/parameter-groups";
import { SCRAPE_LIMITS } from "~/features/scrape/types/limits";
import type { ScrapeModeInfo } from "~/features/scrape/types/modes";
import { defaultSettingsForMode } from "~/features/scrape/types/settings";
import type { ScrapeMode } from "~/features/scrape/types/status";
import {
  isScrapeWorkspaceTheme,
  isScrapeWorkspaceViewport,
  type ScrapeWorkspaceSearch,
  type ScrapeWorkspaceTheme,
  type ScrapeWorkspaceViewport,
  scrapeWorkspacePath,
} from "~/features/scrape/types/workspace";
import { joinUrlInput } from "~/features/scrape/utils/url-input";

/** Hero tab order from the approved composer composition. */
const COMPOSER_MODE_ORDER = [
  "html",
  "design",
  "images",
  "crawl",
] as const satisfies readonly ScrapeMode[];

const TAB_LABELS: Record<ScrapeMode, string> = {
  html: "HTML",
  design: "DESIGN.md",
  images: "Images",
  crawl: "Crawl Website",
};

const ACTION_LABELS: Record<ScrapeMode, string> = {
  html: "Scrape HTML",
  design: "Generate DESIGN.md",
  images: "Scrape Images",
  crawl: "Crawl Website",
};

const designSelects = ADVANCED_PARAMETER_GROUPS.design.flatMap((group) => group.selects);
const viewportSpec = designSelects.find((spec) => spec.key === "viewport");
const themeSpec = designSelects.find((spec) => spec.key === "theme");
const maxPagesSpec = ADVANCED_PARAMETER_GROUPS.crawl
  .flatMap((group) => group.numbers)
  .find((spec) => spec.key === "maxPages");
const crawlDefaults = defaultSettingsForMode("crawl");
const designDefaults = defaultSettingsForMode("design");
const SCHEMA_MAX_PAGES = Math.min(
  maxPagesSpec?.max ?? SCRAPE_LIMITS.maxPages,
  SCRAPE_LIMITS.maxPages,
);
/** Signed-out visitors see the entry plan cap; signed-in users see their period cap. */
const FREE_PLAN_PAGE_CAP = getPlanDefinition("free").entitlements.maxPagesPerCrawl;

function isValidTarget(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return (parsed.protocol === "http:" || parsed.protocol === "https:") && parsed.hostname !== "";
  } catch {
    return false;
  }
}

/**
 * Landing composer. It never runs an extraction itself: it validates the
 * target, keeps the chosen mode and configuration, and continues into the
 * existing workspace (or sign-in) where the real submission lives.
 */
export function ExtractionComposer({
  modes,
  billing,
  authenticated,
}: {
  modes: readonly ScrapeModeInfo[];
  billing: WorkspaceBillingSnapshot | null;
  authenticated: boolean;
}) {
  const navigate = useNavigate();
  const [mode, setMode] = useState<ScrapeMode>("design");
  const [urlText, setUrlText] = useState("");
  const [maxPages, setMaxPages] = useState(crawlDefaults.maxPages);
  const [viewport, setViewport] = useState<ScrapeWorkspaceViewport>(
    isScrapeWorkspaceViewport(designDefaults.viewport) ? designDefaults.viewport : "desktop",
  );
  const [theme, setTheme] = useState<ScrapeWorkspaceTheme>(
    isScrapeWorkspaceTheme(designDefaults.theme) ? designDefaults.theme : "auto",
  );
  const [error, setError] = useState<string | null>(null);
  const [keyboardFocus, setKeyboardFocus] = useState(false);
  const pointerFocusRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const panelId = useId();

  const activeInfo = modes.find((entry) => entry.mode === mode);
  const available = activeInfo?.available ?? false;
  const planCap = billing ? billing.maxPagesPerCrawl : FREE_PLAN_PAGE_CAP;
  const maxPagesCap = Math.min(SCHEMA_MAX_PAGES, planCap);
  const effectiveMaxPages = Math.min(maxPages, maxPagesCap);
  const modeCost = EXTRACTION_CREDIT_COSTS[mode];
  const creditLabel =
    modeCost.kind === "per_page"
      ? `${modeCost.creditsPerPage} credit per completed page`
      : `${modeCost.credits} credits`;

  useEffect(() => {
    function markPointer() {
      pointerFocusRef.current = true;
    }
    function markKeyboard(event: KeyboardEvent) {
      if (event.key === "Tab") {
        pointerFocusRef.current = false;
      }
    }
    document.addEventListener("pointerdown", markPointer, true);
    document.addEventListener("keydown", markKeyboard, true);
    return () => {
      document.removeEventListener("pointerdown", markPointer, true);
      document.removeEventListener("keydown", markKeyboard, true);
    };
  }, []);

  function selectMode(next: ScrapeMode) {
    setMode(next);
    setError(null);
  }

  function onTabKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    const next = nextTabTarget(event.key, COMPOSER_MODE_ORDER, mode);
    if (!next) return;
    event.preventDefault();
    selectMode(next);
    requestAnimationFrame(() => document.getElementById(`landing-${next}-tab`)?.focus());
  }

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const target = joinUrlInput("https://", urlText);
    if (urlText.trim().length === 0 || !isValidTarget(target)) {
      setError("Enter a public URL, for example https://example.com.");
      inputRef.current?.focus();
      return;
    }
    const search: ScrapeWorkspaceSearch = {
      mode,
      url: target,
      ...(mode === "crawl" ? { maxPages: effectiveMaxPages } : {}),
      ...(mode === "design" ? { viewport, theme } : {}),
    };
    if (!authenticated) {
      void navigate({ to: "/sign-in", search: buildSignInSearch(scrapeWorkspacePath(search)) });
      return;
    }
    void navigate({ to: "/scrape", search });
  }

  return (
    <div
      className="composer"
      data-first-active={mode === COMPOSER_MODE_ORDER[0] ? "true" : "false"}
      data-keyboard-focus={keyboardFocus ? "true" : "false"}
    >
      <div role="tablist" aria-label="Extraction mode" className="composer__tabs">
        {COMPOSER_MODE_ORDER.map((entry) => (
          <button
            key={entry}
            id={`landing-${entry}-tab`}
            type="button"
            role="tab"
            aria-selected={entry === mode}
            aria-controls={panelId}
            tabIndex={entry === mode ? 0 : -1}
            className="composer__tab"
            onClick={() => selectMode(entry)}
            onKeyDown={onTabKeyDown}
          >
            <span className="composer__tab-icon">
              <ModeIcon mode={entry} />
            </span>
            <span className="composer__tab-label">{TAB_LABELS[entry]}</span>
          </button>
        ))}
      </div>

      <form
        id={panelId}
        role="tabpanel"
        aria-labelledby={`landing-${mode}-tab`}
        className="composer__body"
        onSubmit={submit}
      >
        <div className="composer__url">
          <LinkSimpleIcon size={18} aria-hidden="true" className="composer__url-icon" />
          <label htmlFor="landing-url" className="visually-hidden">
            Website URL
          </label>
          <input
            ref={inputRef}
            id="landing-url"
            name="url"
            type="text"
            inputMode="url"
            autoComplete="url"
            spellCheck={false}
            placeholder="https://your-website.com"
            value={urlText}
            onChange={(event) => {
              setUrlText(event.currentTarget.value);
              setError(null);
            }}
            onPointerDown={() => setKeyboardFocus(false)}
            onFocus={() => {
              setKeyboardFocus(!pointerFocusRef.current);
              pointerFocusRef.current = false;
            }}
            onBlur={() => setKeyboardFocus(false)}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "landing-url-error" : undefined}
            className="composer__input"
          />
        </div>

        {error ? (
          <p id="landing-url-error" className="composer__error" role="alert">
            {error}
          </p>
        ) : null}

        <div className="composer__toolbar">
          <div className="composer__meta">
            {mode === "design" && viewportSpec && themeSpec ? (
              <div className="composer__options" key="design">
                <label className="composer__control">
                  <span>Viewport</span>
                  <select
                    value={viewport}
                    onChange={(event) => {
                      const value = event.currentTarget.value;
                      if (isScrapeWorkspaceViewport(value)) setViewport(value);
                    }}
                  >
                    {viewportSpec.options.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="composer__control">
                  <span>Theme</span>
                  <select
                    value={theme}
                    onChange={(event) => {
                      const value = event.currentTarget.value;
                      if (isScrapeWorkspaceTheme(value)) setTheme(value);
                    }}
                  >
                    {themeSpec.options.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            ) : null}

            {mode === "crawl" && maxPagesSpec ? (
              <div className="composer__options" key="crawl">
                <label className="composer__control">
                  <span>Max pages</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={maxPagesSpec.min}
                    max={maxPagesCap}
                    value={effectiveMaxPages}
                    onChange={(event) => {
                      const next = event.currentTarget.valueAsNumber;
                      if (!Number.isFinite(next)) return;
                      setMaxPages(
                        Math.min(maxPagesCap, Math.max(maxPagesSpec.min, Math.round(next))),
                      );
                    }}
                  />
                </label>
              </div>
            ) : null}

            <p className="composer__cost">{creditLabel}</p>
          </div>

          <button type="submit" className="button-primary composer__submit" disabled={!available}>
            {ACTION_LABELS[mode]}
          </button>
        </div>

        {available ? null : (
          <p className="composer__unavailable">This mode is not available in this environment.</p>
        )}
      </form>
    </div>
  );
}

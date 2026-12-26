import { LinkSimpleIcon } from "@phosphor-icons/react";
import { useNavigate } from "@tanstack/react-router";
import { type SubmitEvent, useEffect, useId, useRef, useState } from "react";
import { buildSignInSearch } from "~/features/auth/guards";
import { EXTRACTION_CREDIT_COSTS, getPlanDefinition } from "~/features/billing/catalog";
import type { WorkspaceBillingSnapshot } from "~/features/billing/types";
import { COMPOSER_FIRST_MODE } from "~/features/scrape/components/composer/composer-config";
import { ComposerTabs } from "~/features/scrape/components/composer/composer-tabs";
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
import { ComposerAction } from "./composer-action";
import { ComposerModeOptions } from "./composer-mode-options";

const maxPagesSpec = ADVANCED_PARAMETER_GROUPS.crawl
  .flatMap((group) => group.numbers)
  .find((spec) => spec.key === "maxPages");
const crawlDefaults = defaultSettingsForMode("crawl");
const designDefaults = defaultSettingsForMode("design");
const SCHEMA_MAX_PAGES = Math.min(
  maxPagesSpec?.max ?? SCRAPE_LIMITS.maxPages,
  SCRAPE_LIMITS.maxPages,
);
const MAX_PAGES_MIN = maxPagesSpec?.min ?? 1;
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
  initialUrl = "",
  idPrefix = "landing",
}: {
  modes: readonly ScrapeModeInfo[];
  billing: WorkspaceBillingSnapshot | null;
  authenticated: boolean;
  /** Prefills the URL field; the visitor still chooses the mode and submits. */
  initialUrl?: string;
  /** Keeps the tab, panel and input ids unique when the composer repeats. */
  idPrefix?: string;
}) {
  const navigate = useNavigate();
  const [mode, setMode] = useState<ScrapeMode>("design");
  const [urlText, setUrlText] = useState(initialUrl);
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
  const maxPagesCap = Math.max(MAX_PAGES_MIN, Math.min(SCHEMA_MAX_PAGES, planCap));
  const effectiveMaxPages = Math.min(Math.max(maxPages, MAX_PAGES_MIN), maxPagesCap);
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
      data-first-active={mode === COMPOSER_FIRST_MODE ? "true" : "false"}
      data-keyboard-focus={keyboardFocus ? "true" : "false"}
    >
      <ComposerTabs mode={mode} panelId={panelId} idPrefix={idPrefix} onModeChange={selectMode} />

      <form
        id={panelId}
        role="tabpanel"
        aria-labelledby={`${idPrefix}-${mode}-tab`}
        className="composer__body"
        onSubmit={submit}
      >
        <div className="composer__url">
          <LinkSimpleIcon size={18} aria-hidden="true" className="composer__url-icon" />
          <label htmlFor={`${idPrefix}-url`} className="visually-hidden">
            Website URL
          </label>
          <input
            ref={inputRef}
            id={`${idPrefix}-url`}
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
            aria-describedby={error ? `${idPrefix}-url-error` : undefined}
            className="composer__input"
          />
        </div>

        {error ? (
          <p id={`${idPrefix}-url-error`} className="composer__error" role="alert">
            {error}
          </p>
        ) : null}

        <div className="composer__toolbar">
          <div className="composer__meta">
            <ComposerModeOptions
              mode={mode}
              viewport={viewport}
              theme={theme}
              maxPages={effectiveMaxPages}
              maxPagesMin={MAX_PAGES_MIN}
              maxPagesCap={maxPagesCap}
              onViewportChange={setViewport}
              onThemeChange={setTheme}
              onMaxPagesChange={setMaxPages}
            />
            <p key={creditLabel} className="composer__cost">
              {creditLabel}
            </p>
          </div>

          <ComposerAction mode={mode} disabled={!available} />
        </div>

        {available ? null : (
          <p className="composer__unavailable">This mode is not available in this environment.</p>
        )}
      </form>
    </div>
  );
}

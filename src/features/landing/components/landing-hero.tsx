import { ArrowRightIcon } from "@phosphor-icons/react";
import { useNavigate } from "@tanstack/react-router";
import { type FormEvent, type KeyboardEvent, useId, useRef, useState } from "react";
import { nextTabTarget } from "~/components/ui/tab-navigation";
import { buildSignInSearch } from "~/features/auth/guards";
import { estimateExtractionCredits } from "~/features/billing/catalog";
import { ModeIcon } from "~/features/scrape/components/shared/mode-icon";
import { ADVANCED_PARAMETER_GROUPS } from "~/features/scrape/services/workspace/parameter-groups";
import type { ScrapeModeInfo } from "~/features/scrape/types/modes";
import { SCRAPE_MODE_ORDER } from "~/features/scrape/types/modes";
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
import { joinUrlInput, splitUrlInput } from "~/features/scrape/utils/url-input";

function isValidTarget(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return (parsed.protocol === "http:" || parsed.protocol === "https:") && parsed.hostname !== "";
  } catch {
    return false;
  }
}

const designSelects = ADVANCED_PARAMETER_GROUPS.design.flatMap((group) => group.selects);
const viewportSpec = designSelects.find((spec) => spec.key === "viewport");
const themeSpec = designSelects.find((spec) => spec.key === "theme");
const maxPagesSpec = ADVANCED_PARAMETER_GROUPS.crawl
  .flatMap((group) => group.numbers)
  .find((spec) => spec.key === "maxPages");
const crawlDefaults = defaultSettingsForMode("crawl");
const designDefaults = defaultSettingsForMode("design");

/**
 * Landing composer. It never runs an extraction itself: it validates the
 * target, keeps the chosen mode and configuration, and continues into the
 * existing workspace (or sign-in) where the real submission lives.
 */
export function LandingHero({
  modes,
  authenticated,
}: {
  modes: readonly ScrapeModeInfo[];
  authenticated: boolean;
}) {
  const navigate = useNavigate();
  const ordered = [...modes].sort(
    (a, b) => SCRAPE_MODE_ORDER.indexOf(a.mode) - SCRAPE_MODE_ORDER.indexOf(b.mode),
  );
  const [mode, setMode] = useState<ScrapeMode>("design");
  const [protocol, setProtocol] = useState(splitUrlInput("").protocol);
  const [urlText, setUrlText] = useState("");
  const [maxPages, setMaxPages] = useState(crawlDefaults.maxPages);
  const [viewport, setViewport] = useState<ScrapeWorkspaceViewport>(
    isScrapeWorkspaceViewport(designDefaults.viewport) ? designDefaults.viewport : "desktop",
  );
  const [theme, setTheme] = useState<ScrapeWorkspaceTheme>(
    isScrapeWorkspaceTheme(designDefaults.theme) ? designDefaults.theme : "auto",
  );
  const [error, setError] = useState<string | null>(null);
  const panelId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  const active = ordered.find((entry) => entry.mode === mode) ?? ordered[0];
  const order = ordered.map((entry) => entry.mode);
  const estimate =
    mode === "crawl"
      ? estimateExtractionCredits({ mode: "crawl", maxPages })
      : estimateExtractionCredits({ mode });

  function selectMode(next: ScrapeMode) {
    setMode(next);
    setError(null);
  }

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const next = nextTabTarget(event.key, order, mode);
    if (!next) return;
    event.preventDefault();
    selectMode(next);
    requestAnimationFrame(() => document.getElementById(`landing-${next}-tab`)?.focus());
  }

  function onUrlChange(value: string) {
    const split = splitUrlInput(value);
    if (/^https?:\/\//i.test(value.trim())) {
      setProtocol(split.protocol);
      setUrlText(split.rest);
    } else {
      setUrlText(value);
    }
    setError(null);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const target = joinUrlInput(protocol, urlText);
    if (urlText.trim().length === 0 || !isValidTarget(target)) {
      setError("Enter a public URL, for example https://example.com.");
      inputRef.current?.focus();
      return;
    }
    const search: ScrapeWorkspaceSearch = {
      mode,
      url: target,
      ...(mode === "crawl" ? { maxPages } : {}),
      ...(mode === "design" ? { viewport, theme } : {}),
    };
    if (!authenticated) {
      void navigate({ to: "/sign-in", search: buildSignInSearch(scrapeWorkspacePath(search)) });
      return;
    }
    void navigate({ to: "/scrape", search });
  }

  return (
    <div className="composer">
      <div role="tablist" aria-label="Extraction mode" className="composer__tabs">
        {ordered.map((entry) => (
          <button
            key={entry.mode}
            id={`landing-${entry.mode}-tab`}
            type="button"
            role="tab"
            aria-selected={entry.mode === mode}
            aria-controls={panelId}
            tabIndex={entry.mode === mode ? 0 : -1}
            className="composer__tab"
            onClick={() => selectMode(entry.mode)}
            onKeyDown={onTabKeyDown}
          >
            <ModeIcon mode={entry.mode} />
            <span>{entry.label}</span>
          </button>
        ))}
      </div>

      <form className="composer__form" onSubmit={submit}>
        <div className="composer__field">
          <label htmlFor="landing-url" className="visually-hidden">
            Website URL
          </label>
          <span className="composer__protocol" aria-hidden="true">
            {protocol}
          </span>
          <input
            ref={inputRef}
            id="landing-url"
            name="url"
            type="text"
            inputMode="url"
            autoComplete="url"
            spellCheck={false}
            placeholder="your-site.com/page"
            value={urlText}
            onChange={(event) => onUrlChange(event.currentTarget.value)}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "landing-url-error" : undefined}
            className="composer__input"
          />
          <button
            type="submit"
            className="button-primary composer__submit"
            disabled={!active?.available}
          >
            {authenticated ? "Extract" : "Sign in to extract"}
            <ArrowRightIcon size={15} weight="bold" aria-hidden="true" />
          </button>
        </div>

        {error ? (
          <p id="landing-url-error" className="composer__error" role="alert">
            {error}
          </p>
        ) : null}

        <div id={panelId} role="tabpanel" aria-labelledby={`landing-${mode}-tab`}>
          <div className="composer__options" key={mode}>
            {mode === "design" && viewportSpec && themeSpec ? (
              <>
                <label className="composer__option">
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
                <label className="composer__option">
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
              </>
            ) : null}

            {mode === "crawl" && maxPagesSpec ? (
              <label className="composer__option">
                <span>Max pages</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={maxPagesSpec.min}
                  max={maxPagesSpec.max}
                  value={maxPages}
                  onChange={(event) => {
                    const next = event.currentTarget.valueAsNumber;
                    if (!Number.isFinite(next)) return;
                    setMaxPages(
                      Math.min(
                        maxPagesSpec.max,
                        Math.max(maxPagesSpec.min, Math.round(next)),
                      ),
                    );
                  }}
                />
              </label>
            ) : null}

            {mode === "html" || mode === "images" ? (
              <p className="composer__hint">
                {mode === "html"
                  ? "Captures the rendered page, a safe preview and the HTML source."
                  : "Discovers images, measures them, and stores the ones it can access."}
              </p>
            ) : null}

            <p className="composer__cost">
              {mode === "crawl"
                ? `${estimate.reservedCredits} credits reserved · 1 per completed page`
                : `${estimate.reservedCredits} credits${estimate.includesEnrichment ? " · includes AI enrichment when available" : ""}`}
            </p>
          </div>
        </div>

        {active ? <p className="composer__description">{active.description}</p> : null}
        {active && !active.available ? (
          <p className="composer__unavailable">This mode is not available in this environment.</p>
        ) : null}
      </form>
    </div>
  );
}

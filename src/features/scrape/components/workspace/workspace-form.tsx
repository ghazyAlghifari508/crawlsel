import { CircleNotchIcon, LinkSimpleIcon } from "@phosphor-icons/react";
import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import { type SubmitEvent, useRef, useState } from "react";
import { copy } from "~/config/copy";
import { buildSignInSearch } from "~/features/auth/guards";
import { WorkspaceCostEstimateLine } from "~/features/billing/components/workspace-credit-bar";
import type { WorkspaceBillingSnapshot } from "~/features/billing/types";
import { COMPOSER_ACTION_LABELS } from "~/features/scrape/components/composer/composer-config";
import { ScrapeApiError, submitScrape } from "~/features/scrape/services/http/client";
import { SCRAPE_LIMITS } from "~/features/scrape/types/limits";
import {
  type AdvancedParameterGroup,
  type AnySettings,
  designViewIssue,
  type NumericParameterSpec,
  type ToggleParameterSpec,
  validateParameterGroup,
} from "~/features/scrape/types/parameter-spec";
import { defaultSettingsForMode } from "~/features/scrape/types/settings";
import type { ScrapeMode } from "~/features/scrape/types/status";
import { scrapeSubmissionResponseSchema } from "~/features/scrape/types/submission";
import { joinUrlInput, splitUrlInput } from "~/features/scrape/utils/url-input";
import { Notice } from "../shared/notice";
import { AdvancedPanel } from "./advanced-panel";

function defaultSettingsByMode(): Record<ScrapeMode, AnySettings> {
  return {
    design: { ...defaultSettingsForMode("design") },
    html: { ...defaultSettingsForMode("html") },
    crawl: { ...defaultSettingsForMode("crawl") },
    images: { ...defaultSettingsForMode("images") },
  };
}

/**
 * One form for every mode. Only the active mode's settings object is ever read
 * or written, so a parameter cannot leak between modes; the settings reset to
 * schema defaults when the mode changes.
 */
export function WorkspaceForm({
  mode,
  groups,
  available,
  maxDesignViews,
  billing = null,
  authenticated = true,
  onUnauthenticated,
  initialUrl,
  initialSettings,
  resetVersion = 0,
  panelId,
}: {
  mode: ScrapeMode;
  groups: ReadonlyArray<AdvancedParameterGroup>;
  available: boolean;
  maxDesignViews: number;
  billing?: WorkspaceBillingSnapshot | null;
  authenticated?: boolean;
  onUnauthenticated?: () => Promise<void> | void;
  initialUrl?: string;
  initialSettings?: Partial<AnySettings>;
  resetVersion?: number;
  panelId?: string;
}) {
  const navigate = useNavigate();
  const router = useRouter();
  const initialUrlParts = splitUrlInput(initialUrl ?? "");
  const [settingsByMode, setSettingsByMode] = useState<Record<ScrapeMode, AnySettings>>(() => {
    const defaults = defaultSettingsByMode();
    if (!initialSettings) return defaults;
    return { ...defaults, [mode]: { ...defaults[mode], ...initialSettings } };
  });
  const [urlText, setUrlText] = useState(initialUrlParts.rest);
  const [protocol, setProtocol] = useState(initialUrlParts.protocol);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [disclosureMode, setDisclosureMode] = useState(mode);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const [prevAuthenticated, setPrevAuthenticated] = useState(authenticated);
  const [prevResetVersion, setPrevResetVersion] = useState(resetVersion);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [fieldIssues, setFieldIssues] = useState<Record<string, string>>({});
  const submitting = useRef(false);
  const requestKey = useRef<{ body: string; key: string } | null>(null);

  if (authenticated !== prevAuthenticated) {
    setPrevAuthenticated(authenticated);
    if (authenticated) {
      setSessionExpired(false);
    }
  }

  if (disclosureMode !== mode) {
    setDisclosureMode(mode);
    setAdvancedOpen(false);
    setFieldIssues({});
  }

  if (resetVersion !== prevResetVersion) {
    setPrevResetVersion(resetVersion);
    setUrlText("");
    setProtocol("https://");
    setSettingsByMode(defaultSettingsByMode());
    setAdvancedOpen(false);
    setError(null);
    setFieldIssues({});
    setSessionExpired(false);
  }

  const settings = settingsByMode[mode];

  function updateSettings(patch: AnySettings) {
    setSettingsByMode((current) => ({ ...current, [mode]: { ...current[mode], ...patch } }));
    setError(null);
  }

  function resetSettings() {
    setSettingsByMode((current) => ({ ...current, [mode]: defaultSettingsByMode()[mode] }));
    setFieldIssues({});
    setError(null);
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

  function onNumberChange(key: NumericParameterSpec["key"], displayValue: number) {
    updateSettings({ [key]: displayValue });
  }

  function onToggleChange(key: ToggleParameterSpec["key"], value: boolean) {
    updateSettings({ [key]: value });
  }

  function onSelectChange(key: string, value: string) {
    updateSettings({ [key]: value });
  }

  function validate(): Record<string, string> {
    const issues = groups
      .flatMap((group) => validateParameterGroup(group, settings))
      .reduce<Record<string, string>>((accumulator, issue) => {
        accumulator[issue.key] = issue.message;
        return accumulator;
      }, {});
    if (mode === "design") {
      const viewIssue = designViewIssue(
        String(settings.viewport ?? "desktop"),
        String(settings.theme ?? "auto"),
        maxDesignViews,
      );
      if (viewIssue) issues[viewIssue.key] = viewIssue.message;
    }
    if (mode === "crawl") {
      const regex = String(settings.urlRegex ?? "");
      if (regex.length > SCRAPE_LIMITS.regexChars) {
        issues.urlRegex = `The URL filter is limited to ${SCRAPE_LIMITS.regexChars} characters.`;
      } else if (regex.length > 0) {
        try {
          new RegExp(regex);
        } catch {
          issues.urlRegex = "The URL filter is not a valid regular expression.";
        }
      }
    }
    return issues;
  }

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || !available || !authenticated) return;
    const issues = validate();
    setFieldIssues(issues);
    if (Object.keys(issues).length > 0) {
      setError({ message: "Fix the highlighted parameters before starting." });
      return;
    }
    const body = { url: joinUrlInput(protocol, urlText), mode, settings };
    submitting.current = true;
    setPending(true);
    setError(null);
    setSessionExpired(false);
    const serialized = JSON.stringify(body);
    if (requestKey.current?.body !== serialized) {
      requestKey.current = { body: serialized, key: crypto.randomUUID() };
    }
    try {
      const response = await submitScrape(
        body as Parameters<typeof submitScrape>[0],
        requestKey.current.key,
      );
      const parsed = scrapeSubmissionResponseSchema.safeParse(response);
      if (!parsed.success) {
        setError({ message: "The server returned an unexpected response." });
        return;
      }
      await navigate({
        to: "/scrape/$id",
        params: { id: parsed.data.scrape.id },
        search: { mode },
      });
      void router.invalidate({ filter: (match) => match.routeId === "/_app" });
    } catch (cause) {
      if (cause instanceof ScrapeApiError && cause.code === "UNAUTHENTICATED") {
        setSessionExpired(true);
        await onUnauthenticated?.();
        return;
      }
      setError({
        message:
          cause instanceof ScrapeApiError
            ? cause.message
            : "The extraction could not be started. Check your connection and try again.",
        code: cause instanceof ScrapeApiError ? cause.code : undefined,
      });
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  const signInSearch = buildSignInSearch(`/scrape?mode=${mode}`);
  const requiresAuthNotice = !authenticated || sessionExpired;
  const submitLabel = pending ? copy.workspace.form.submitting : COMPOSER_ACTION_LABELS[mode];

  return (
    <form
      id={panelId}
      role={panelId ? "tabpanel" : undefined}
      aria-labelledby={panelId ? `workspace-${mode}-tab` : undefined}
      className="composer__body workspace-composer"
      onSubmit={(event) => void submit(event)}
    >
      <fieldset disabled={pending || !available} className="workspace-composer__fieldset">
        <div className="composer__url workspace-composer__url">
          <LinkSimpleIcon size={18} aria-hidden="true" className="composer__url-icon" />
          <span className="workspace-composer__protocol" aria-hidden="true">
            {protocol}
          </span>
          <label htmlFor="scrape-url" className="visually-hidden">
            {copy.workspace.form.urlLabel}
          </label>
          <input
            id="scrape-url"
            name="url"
            inputMode="url"
            autoComplete="url"
            required
            maxLength={SCRAPE_LIMITS.urlChars}
            placeholder={copy.workspace.form.urlPlaceholder}
            value={urlText}
            onChange={(event) => onUrlChange(event.currentTarget.value)}
            aria-invalid={Boolean(error)}
            className="composer__input"
          />
        </div>

        {requiresAuthNotice ? (
          <div className="workspace-composer__notice">
            <Notice
              tone={sessionExpired ? "error" : "info"}
              title={
                sessionExpired ? copy.auth.notice.expiredTitle : copy.workspace.form.signInRequired
              }
            >
              {sessionExpired ? copy.auth.notice.expiredBody : copy.workspace.form.signInBody}
            </Notice>
            <div className="sign-in-notice__actions">
              <Link to="/sign-in" search={signInSearch} className="button-primary button--small">
                {copy.workspace.form.signIn}
              </Link>
            </div>
          </div>
        ) : null}

        {!available ? (
          <div className="workspace-composer__notice">
            <Notice title={copy.workspace.form.unavailable}>
              {copy.workspace.form.unavailableHint}
            </Notice>
          </div>
        ) : null}

        {groups.length > 0 ? (
          <AdvancedPanel
            open={advancedOpen}
            onToggle={() => setAdvancedOpen((open) => !open)}
            groups={groups}
            settings={settings}
            issues={fieldIssues}
            urlRegex={String(settings.urlRegex ?? "")}
            onUrlRegexChange={(value) => updateSettings({ urlRegex: value })}
            onNumberChange={onNumberChange}
            onToggleChange={onToggleChange}
            onSelectChange={onSelectChange}
            onReset={resetSettings}
          />
        ) : null}
      </fieldset>

      <div className="workspace-composer__footer">
        <WorkspaceCostEstimateLine
          mode={mode}
          settings={settings}
          billing={authenticated ? billing : null}
        />
        <button
          type="submit"
          className="button-primary workspace-composer__submit"
          disabled={pending || !available || !authenticated || urlText.trim().length === 0}
        >
          {pending ? (
            <CircleNotchIcon size={16} weight="bold" aria-hidden="true" className="spin" />
          ) : null}
          <span>{submitLabel}</span>
        </button>
      </div>

      {error ? (
        <div className="workspace-composer__notice workspace-composer__notice--footer">
          <Notice tone="error">
            {error.message}{" "}
            {error.code === "INSUFFICIENT_CREDITS" || error.code === "PLAN_ENTITLEMENT_EXCEEDED" ? (
              <Link to="/pricing" className="inline-link">
                View plans
              </Link>
            ) : error.code === "QUEUE_CAPACITY" ? (
              <Link to="/scrape/history" className="inline-link">
                View active jobs
              </Link>
            ) : null}
          </Notice>
        </div>
      ) : null}
    </form>
  );
}

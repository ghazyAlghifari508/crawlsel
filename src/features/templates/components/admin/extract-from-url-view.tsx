import {
  ArrowRight,
  Check,
  ChevronDown,
  Code2,
  FileText,
  Globe,
  SlidersHorizontal,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Notice } from "~/features/scrape/components/shared/notice";
import { ParameterGroup } from "~/features/scrape/components/workspace/parameter-group";
import { SCRAPE_LIMITS } from "~/features/scrape/types/limits";
import {
  type AnySettings,
  createAdvancedParameterGroups,
  designViewIssue,
  validateParameterGroup,
} from "~/features/scrape/types/parameter-spec";
import {
  crawlSettingsSchema,
  designSettingsSchema,
  htmlSettingsSchema,
  normalizeScrapeInput,
} from "~/features/scrape/types/request";
import type { TemplateCreationMeta } from "~/features/templates/types/creation";
import type { TemplateType } from "~/features/templates/types/template";
import {
  apiGetTemplateCreationMeta,
  apiStartTemplateExtraction,
  createClientIdempotencyKey,
} from "./admin-creation-api";

const DEFAULT_DESIGN_SETTINGS = designSettingsSchema.parse({});
const DEFAULT_HTML_SETTINGS = htmlSettingsSchema.parse({});

export function ExtractFromUrlView({
  onStarted,
  onCancel,
}: {
  onStarted: (intentId: string) => void;
  onCancel: () => void;
}) {
  const [templateType, setTemplateType] = useState<TemplateType>("design_md");
  const [url, setUrl] = useState("");
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [designSettings, setDesignSettings] = useState<AnySettings>(() => ({
    ...DEFAULT_DESIGN_SETTINGS,
  }));
  const [htmlSettings, setHtmlSettings] = useState<AnySettings>(() => ({
    ...DEFAULT_HTML_SETTINGS,
  }));
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [meta, setMeta] = useState<TemplateCreationMeta | null>(null);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [optionIssues, setOptionIssues] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const idempotencyKeyRef = useRef<string>(createClientIdempotencyKey("tpl-extract"));
  const busyRef = useRef(false);

  const parameterGroups = useMemo(
    () =>
      createAdvancedParameterGroups(
        {
          maxPages: crawlSettingsSchema.shape.maxPages,
          maxDepth: crawlSettingsSchema.shape.maxDepth,
          waitMs: htmlSettingsSchema.shape.waitMs,
        },
        {
          maxDesignViews: SCRAPE_LIMITS.designViews,
          crawlDefaults: { maxPages: 10, maxDepth: 2 },
        },
      ),
    [],
  );

  useEffect(() => {
    let active = true;
    void apiGetTemplateCreationMeta()
      .then((result) => {
        if (active) setMeta(result);
      })
      .catch((err: unknown) => {
        if (active) {
          setMetaError(err instanceof Error ? err.message : "Could not load extraction costs.");
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const scrapeMode = templateType === "design_md" ? "design" : "html";
  const groups = parameterGroups[scrapeMode];
  const currentSettings = templateType === "design_md" ? designSettings : htmlSettings;
  const setCurrentSettings = templateType === "design_md" ? setDesignSettings : setHtmlSettings;
  const cost = meta ? meta[templateType] : null;
  const insufficientCredits = cost !== null && cost.availableCredits < cost.credits;
  const atCapacity = cost !== null && cost.activeJobs >= cost.concurrentJobsLimit;

  function validateForm(): string | null {
    setOptionIssues({});
    let normalizedUrl: string;
    try {
      normalizedUrl = normalizeScrapeInput(url);
    } catch {
      setFieldError("Enter a valid public http:// or https:// website URL.");
      return null;
    }
    const issues: Record<string, string> = {};
    for (const group of groups) {
      for (const issue of validateParameterGroup(group, currentSettings)) {
        issues[issue.key] = issue.message;
      }
    }
    if (templateType === "design_md") {
      const viewIssue = designViewIssue(
        String(currentSettings.viewport ?? "desktop"),
        String(currentSettings.theme ?? "auto"),
        SCRAPE_LIMITS.designViews,
      );
      if (viewIssue) issues[viewIssue.key] = viewIssue.message;
    }
    if (Object.keys(issues).length > 0) {
      setOptionIssues(issues);
      setOptionsOpen(true);
      return null;
    }
    setFieldError(null);
    return normalizedUrl;
  }

  async function handleSubmit() {
    if (busyRef.current || !rightsConfirmed) return;
    const normalizedUrl = validateForm();
    if (!normalizedUrl) return;
    busyRef.current = true;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const key = idempotencyKeyRef.current;
      const intent =
        templateType === "design_md"
          ? await apiStartTemplateExtraction({
              type: "design_md",
              url: normalizedUrl,
              settings: designSettingsSchema.parse(currentSettings),
              rightsConfirmed: true,
              idempotencyKey: key,
            })
          : await apiStartTemplateExtraction({
              type: "html",
              url: normalizedUrl,
              settings: htmlSettingsSchema.parse(currentSettings),
              rightsConfirmed: true,
              idempotencyKey: key,
            });
      idempotencyKeyRef.current = createClientIdempotencyKey("tpl-extract");
      onStarted(intent.id);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Could not start extraction.");
    } finally {
      busyRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <div className="admin-tpl-extract">
      <fieldset className="field-group admin-tpl-fieldset-reset">
        <legend className="field-label">Template type</legend>
        <div className="admin-tpl-extract__types">
          <label
            className={
              templateType === "design_md"
                ? "admin-tpl-extract-type admin-tpl-extract-type--selected"
                : "admin-tpl-extract-type"
            }
          >
            <input
              type="radio"
              name="templateType"
              value="design_md"
              className="visually-hidden"
              checked={templateType === "design_md"}
              disabled={submitting}
              onChange={() => {
                setTemplateType("design_md");
                setOptionIssues({});
                idempotencyKeyRef.current = createClientIdempotencyKey("tpl-extract");
              }}
            />
            <FileText size={16} strokeWidth={1.75} aria-hidden="true" />
            <span>DESIGN.md</span>
            {templateType === "design_md" ? (
              <Check
                size={14}
                strokeWidth={2}
                className="admin-tpl-extract-type__check"
                aria-hidden="true"
              />
            ) : null}
          </label>
          <label
            className={
              templateType === "html"
                ? "admin-tpl-extract-type admin-tpl-extract-type--selected"
                : "admin-tpl-extract-type"
            }
          >
            <input
              type="radio"
              name="templateType"
              value="html"
              className="visually-hidden"
              checked={templateType === "html"}
              disabled={submitting}
              onChange={() => {
                setTemplateType("html");
                setOptionIssues({});
                idempotencyKeyRef.current = createClientIdempotencyKey("tpl-extract");
              }}
            />
            <Code2 size={16} strokeWidth={1.75} aria-hidden="true" />
            <span>HTML</span>
            {templateType === "html" ? (
              <Check
                size={14}
                strokeWidth={2}
                className="admin-tpl-extract-type__check"
                aria-hidden="true"
              />
            ) : null}
          </label>
        </div>
      </fieldset>

      <label className="field-group">
        <span className="field-label">Website URL</span>
        <div className="admin-search">
          <Globe size={16} strokeWidth={1.75} className="admin-search__icon" aria-hidden="true" />
          <input
            type="url"
            inputMode="url"
            className="field admin-search__input"
            placeholder="https://example.com"
            value={url}
            disabled={submitting}
            aria-invalid={Boolean(fieldError)}
            onChange={(event) => {
              setUrl(event.currentTarget.value);
              setFieldError(null);
              idempotencyKeyRef.current = createClientIdempotencyKey("tpl-extract");
            }}
          />
        </div>
        {fieldError ? (
          <span className="field-error" role="alert">
            {fieldError}
          </span>
        ) : null}
      </label>

      <div className="admin-tpl-extract__options">
        <button
          type="button"
          className="admin-tpl-options-toggle"
          aria-expanded={optionsOpen}
          disabled={submitting}
          onClick={() => setOptionsOpen((open) => !open)}
        >
          <SlidersHorizontal size={14} strokeWidth={1.75} aria-hidden="true" />
          <span>Options</span>
          <ChevronDown
            size={14}
            strokeWidth={1.75}
            aria-hidden="true"
            className={
              optionsOpen
                ? "admin-tpl-options-chevron admin-tpl-options-chevron--open"
                : "admin-tpl-options-chevron"
            }
          />
        </button>
        {optionsOpen ? (
          <div className="admin-tpl-options-body">
            {groups.map((group) => (
              <ParameterGroup
                key={group.key}
                group={group}
                settings={currentSettings}
                issues={optionIssues}
                onNumberChange={(key, value) => {
                  setCurrentSettings((prev) => ({ ...prev, [key]: value }));
                  idempotencyKeyRef.current = createClientIdempotencyKey("tpl-extract");
                }}
                onToggleChange={(key, value) => {
                  setCurrentSettings((prev) => ({ ...prev, [key]: value }));
                  idempotencyKeyRef.current = createClientIdempotencyKey("tpl-extract");
                }}
                onSelectChange={(key, value) => {
                  setCurrentSettings((prev) => ({ ...prev, [key]: value }));
                  idempotencyKeyRef.current = createClientIdempotencyKey("tpl-extract");
                }}
              />
            ))}
          </div>
        ) : null}
      </div>

      <label className="admin-tpl-rights-check">
        <input
          type="checkbox"
          checked={rightsConfirmed}
          disabled={submitting}
          onChange={(event) => setRightsConfirmed(event.currentTarget.checked)}
        />
        <span>I have permission to extract and redistribute the relevant website resources.</span>
      </label>

      {submitError ? <Notice tone="error">{submitError}</Notice> : null}
      {metaError ? <Notice tone="error">{metaError}</Notice> : null}
      {insufficientCredits && cost ? (
        <Notice tone="error">
          Insufficient credits: requires {cost.credits} credits ({cost.availableCredits} available).
        </Notice>
      ) : null}
      {atCapacity && cost ? (
        <Notice tone="info">
          Active job limit reached ({cost.activeJobs}/{cost.concurrentJobsLimit}). Wait for an
          extraction to finish.
        </Notice>
      ) : null}

      <div className="admin-tpl-extract__cost">
        {cost ? (
          <>
            <span>
              {cost.credits} {cost.credits === 1 ? "credit" : "credits"}
              {cost.includesEnrichment ? " · includes AI enrichment when available" : ""}
            </span>
            <span className="admin-tpl-extract__balance">
              {cost.availableCredits.toLocaleString("en-US")} available on {cost.planName}
            </span>
          </>
        ) : (
          <span>Loading extraction cost…</span>
        )}
      </div>

      <div className="dialog__actions admin-tpl-ext-footer">
        <button type="button" className="button-secondary" disabled={submitting} onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className="button-primary"
          disabled={
            !rightsConfirmed || !url.trim() || submitting || insufficientCredits || atCapacity
          }
          onClick={() => void handleSubmit()}
        >
          {submitting ? "Starting…" : "Start extraction"}
          {!submitting ? <ArrowRight size={15} strokeWidth={2} aria-hidden="true" /> : null}
        </button>
      </div>
    </div>
  );
}

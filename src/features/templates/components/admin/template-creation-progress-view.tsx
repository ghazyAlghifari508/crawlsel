import { Link } from "@tanstack/react-router";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  RotateCw,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AdminPage } from "~/features/admin/components/admin-page";
import { StageList } from "~/features/scrape/components/progress/stage-list";
import { Notice } from "~/features/scrape/components/shared/notice";
import { presentScrapeError } from "~/features/scrape/types/error-presentation";
import { buildProgressView, type StageView } from "~/features/scrape/types/progress";
import { TYPE_LABELS } from "~/features/templates/components/labels";
import type { TemplateCreationIntentDetail } from "~/features/templates/types/creation";
import {
  apiGetTemplateCreationIntent,
  apiRetryTemplateExtraction,
  apiRetryTemplateIngestion,
} from "./admin-creation-api";

const POLL_MS = 2_500;

function isActiveIntentStatus(status: TemplateCreationIntentDetail["status"]): boolean {
  return status === "awaiting_extraction" || status === "ready_to_ingest" || status === "ingesting";
}

function buildCreationStages(intent: TemplateCreationIntentDetail): {
  stages: StageView[];
  summaryLabel: string;
} {
  const mode = intent.templateType === "design_md" ? "design" : "html";
  const baseProgress = buildProgressView({
    id: intent.scrapeId ?? intent.id,
    sourceUrl: intent.sourceUrl,
    domain: intent.sourceHostname,
    title: intent.websiteName,
    mode,
    status:
      intent.status === "ready_to_ingest" ||
      intent.status === "ingesting" ||
      intent.status === "completed" ||
      intent.status === "ingestion_failed"
        ? "completed"
        : (intent.scrapeStatus ?? "queued"),
    metadata: intent.scrapeMetadata ?? {},
    createdAt: intent.createdAt,
    updatedAt: intent.updatedAt,
    crawlScope: null,
    pages: [],
    artifacts: [],
    images: [],
    document: null,
  });

  const draftStage: StageView = {
    key: "preparing-draft",
    status: "saving",
    label: "Preparing template draft",
    state:
      intent.status === "completed"
        ? "done"
        : intent.status === "ingestion_failed"
          ? "failed"
          : intent.status === "ready_to_ingest" || intent.status === "ingesting"
            ? "active"
            : "pending",
    ...(intent.status === "ready_to_ingest" || intent.status === "ingesting"
      ? { description: "Copying verified extraction artifacts into a private template draft." }
      : {}),
  };

  const stages = [...baseProgress.stages, draftStage];
  const summaryLabel =
    draftStage.state === "active"
      ? draftStage.label
      : intent.status === "awaiting_extraction"
        ? baseProgress.summaryLabel
        : intent.stageLabel;

  return { stages, summaryLabel };
}

export function TemplateCreationProgressView({
  initialIntent,
}: {
  initialIntent: TemplateCreationIntentDetail;
}) {
  const [intent, setIntent] = useState(initialIntent);
  const [expanded, setExpanded] = useState(true);
  const [retrying, setRetrying] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const busyRef = useRef(false);

  useEffect(() => {
    setIntent(initialIntent);
  }, [initialIntent]);

  useEffect(() => {
    if (!isActiveIntentStatus(intent.status)) return undefined;
    const timer = setInterval(() => {
      void apiGetTemplateCreationIntent(intent.id)
        .then((next) => setIntent(next))
        .catch(() => undefined);
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [intent.id, intent.status]);

  async function handleRetryIngestion() {
    if (busyRef.current) return;
    busyRef.current = true;
    setRetrying(true);
    setActionError(null);
    try {
      const next = await apiRetryTemplateIngestion(intent.id);
      setIntent(next);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not retry draft creation.");
    } finally {
      busyRef.current = false;
      setRetrying(false);
    }
  }

  async function handleRetryExtraction() {
    if (busyRef.current) return;
    busyRef.current = true;
    setRetrying(true);
    setActionError(null);
    try {
      const next = await apiRetryTemplateExtraction(intent.id);
      setIntent(next);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not retry extraction.");
    } finally {
      busyRef.current = false;
      setRetrying(false);
    }
  }

  const backHeader = (
    <div className="admin-tpl-editor-bar__title-group">
      <Link to="/admin/templates" className="admin-back-link">
        <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />
        Templates / Creating template
      </Link>
      <h1 className="admin-page-header__title">{intent.websiteName || intent.sourceHostname}</h1>
      <p className="admin-page-header__meta">{intent.sourceUrl}</p>
    </div>
  );

  if (intent.status === "completed" && intent.templateId) {
    return (
      <AdminPage>
        {backHeader}
        <section className="admin-tpl-creation-card" aria-live="polite">
          {intent.screenshotUrl ? (
            <div className="admin-tpl-creation-card__shot">
              <img
                src={intent.screenshotUrl}
                alt={`${intent.templateName ?? intent.websiteName} screenshot`}
              />
            </div>
          ) : null}
          <div className="admin-tpl-creation-card__status">
            <CheckCircle2 size={18} strokeWidth={1.75} aria-hidden="true" />
            <span>Template draft created</span>
          </div>
          <div className="admin-tpl-creation-card__copy">
            <p className="admin-tpl-confirm__name">{intent.templateName ?? intent.websiteName}</p>
            <p className="admin-tpl-confirm__url">{intent.sourceUrl}</p>
            <p className="admin-tpl-dialog-text">{TYPE_LABELS[intent.templateType]}</p>
            <p className="admin-tpl-dialog-text">The extracted resources are ready for review.</p>
          </div>
          <div className="admin-tpl-creation-card__actions">
            <Link to="/admin/templates" search={{}} className="button-secondary">
              Back to templates
            </Link>
            <Link
              to="/admin/templates/$templateId/edit"
              params={{ templateId: intent.templateId }}
              className="button-primary"
            >
              Review template
              <ArrowRight size={15} strokeWidth={2} aria-hidden="true" />
            </Link>
          </div>
        </section>
      </AdminPage>
    );
  }

  if (intent.status === "extraction_failed") {
    const presentation = presentScrapeError({
      metadata: intent.scrapeMetadata ?? {},
      status: "failed",
    });
    return (
      <AdminPage>
        {backHeader}
        <section className="admin-tpl-creation-card" aria-live="polite">
          <div className="admin-tpl-creation-card__status admin-tpl-creation-card__status--error">
            <AlertCircle size={18} strokeWidth={1.75} aria-hidden="true" />
            <span>Extraction couldn&apos;t be completed.</span>
          </div>
          <p className="admin-tpl-dialog-text">{presentation.guidance}</p>
          {intent.retryCreditCost !== null ? (
            <p className="admin-tpl-dialog-text">
              Retrying runs a new extraction and reserves {intent.retryCreditCost}{" "}
              {intent.retryCreditCost === 1 ? "credit" : "credits"}.
            </p>
          ) : null}
          {intent.retryHint ? <Notice tone="info">{intent.retryHint}</Notice> : null}
          {actionError ? <Notice tone="error">{actionError}</Notice> : null}
          <div className="admin-tpl-creation-card__actions">
            <Link to="/admin/templates" search={{}} className="button-secondary">
              Back to templates
            </Link>
            {intent.retryAllowed ? (
              <button
                type="button"
                className="button-primary"
                disabled={retrying}
                onClick={() => void handleRetryExtraction()}
              >
                <RotateCw
                  size={15}
                  strokeWidth={1.75}
                  className={retrying ? "spin" : undefined}
                  aria-hidden="true"
                />
                {retrying ? "Retrying…" : "Retry extraction"}
              </button>
            ) : null}
          </div>
        </section>
      </AdminPage>
    );
  }

  if (intent.status === "ingestion_failed") {
    return (
      <AdminPage>
        {backHeader}
        <section className="admin-tpl-creation-card" aria-live="polite">
          <div className="admin-tpl-creation-card__status">
            <CheckCircle2 size={18} strokeWidth={1.75} aria-hidden="true" />
            <span>Extraction completed</span>
          </div>
          <p className="admin-tpl-dialog-lead">Template draft couldn&apos;t be prepared.</p>
          <p className="admin-tpl-dialog-text">
            {intent.failureMessage ?? "A storage or validation error interrupted draft creation."}
          </p>
          <p className="admin-tpl-dialog-text">
            Your extraction resources are still available. Retrying does not run another extraction
            or charge credits.
          </p>
          {actionError ? <Notice tone="error">{actionError}</Notice> : null}
          <div className="admin-tpl-creation-card__actions">
            <Link to="/admin/templates" search={{}} className="button-secondary">
              Back to templates
            </Link>
            <button
              type="button"
              className="button-primary"
              disabled={retrying}
              onClick={() => void handleRetryIngestion()}
            >
              <RotateCw
                size={15}
                strokeWidth={1.75}
                className={retrying ? "spin" : undefined}
                aria-hidden="true"
              />
              {retrying ? "Retrying…" : "Retry draft creation"}
            </button>
          </div>
        </section>
      </AdminPage>
    );
  }

  const { stages, summaryLabel } = buildCreationStages(intent);

  return (
    <AdminPage>
      {backHeader}
      <section className="progress" aria-label="Template creation progress">
        <button
          type="button"
          className="progress__summary"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
        >
          <span className="progress__summary-label">{summaryLabel}</span>
          <span className="progress__summary-tail">
            <span className="progress__segments" aria-hidden="true">
              {stages.map((stage) => (
                <span key={stage.key} className="progress__segment" data-state={stage.state} />
              ))}
            </span>
            <ChevronDown
              size={14}
              strokeWidth={2}
              aria-hidden="true"
              className={
                expanded ? "progress__chevron progress__chevron--open" : "progress__chevron"
              }
            />
          </span>
        </button>
        {expanded ? (
          <div className="progress__details" data-expanded="true">
            <div className="progress__details-inner">
              <StageList stages={stages} />
            </div>
          </div>
        ) : null}
        <p className="admin-tpl-dialog-text">
          Leaving this page will not cancel the extraction. You can return from the Templates list.
        </p>
        <div className="admin-tpl-creation-card__actions">
          <Link to="/admin/templates" search={{}} className="button-secondary">
            Back to templates
          </Link>
        </div>
      </section>
    </AdminPage>
  );
}

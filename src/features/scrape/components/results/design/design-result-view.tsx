import { FileTextIcon, TerminalWindowIcon } from "@phosphor-icons/react";
import { useEffect, useMemo, useState } from "react";
import { EmptyState, EmptyStateDescription, EmptyStateMedia } from "~/components/ui/empty-state";
import { copy } from "~/config/copy";
import { retryScrapeEnrichment, ScrapeApiError } from "~/features/scrape/services/http/client";
import type { ScrapeDetail } from "~/features/scrape/services/read/detail";
import type { DesignTokenModel } from "~/features/scrape/types/design-model";
import { enrichmentRetryResponseSchema } from "~/features/scrape/types/design-result";
import { DESIGN_ENRICHMENT_MAX_ATTEMPTS } from "~/features/scrape/types/limits";
import { projectDesignLanguage } from "~/features/scrape/utils/design/language-tokens";
import { designModelFromEvidence } from "~/features/scrape/utils/design/md-inspector";
import { displaySiteName } from "~/features/scrape/utils/design/site-name";
import { DocumentSurface } from "../../shared/document-surface";
import { ResultTabs } from "../../shared/result-tabs";
import { DesignAgentPromptDialog } from "./design-agent-prompt-dialog";
import { DesignEnrichmentNotice } from "./design-enrichment-notice";
import { DesignTokensView } from "./tokens/design-tokens-view";

type ResultTab = "design" | "tokens";

/**
 * Resolves the structured DesignTokenModel without ever parsing Markdown prose.
 * When a document is present, evidence must match that document. When the
 * document artifact is missing, valid evidence still keeps Design tokens usable.
 */
export function resolveDesignModel(
  visualEvidence: unknown,
  designMd: string,
): DesignTokenModel | null {
  return designModelFromEvidence(visualEvidence, designMd.length > 0 ? designMd : undefined);
}

/**
 * Redesigned DESIGN.md result workspace: two primary tabs (DESIGN.md default,
 * Design tokens), unified document toolbar, structured visual tokens, and
 * honest FIX-02 AI enrichment status/retry integration.
 */
export function DesignResultView({
  detail,
  onRefresh,
}: {
  detail: ScrapeDetail;
  onRefresh?: () => Promise<unknown>;
}) {
  const designMd = detail.document?.designMd ?? "";
  const visualEvidence = detail.metadata.visualEvidence;
  const language = detail.document?.designLanguage;
  const labels = copy.designResult;
  const [activeTab, setActiveTab] = useState<ResultTab>("design");
  const [tokensVisited, setTokensVisited] = useState(false);
  const [agentOpen, setAgentOpen] = useState(false);
  const [retryingEnrichment, setRetryingEnrichment] = useState(false);
  const [retryNotice, setRetryNotice] = useState<string | null>(null);
  const designPanelId = "design-result-design-panel";
  const tokensPanelId = "design-result-tokens-panel";

  const designModel = useMemo(
    () =>
      designMd && !tokensVisited
        ? null
        : language
          ? projectDesignLanguage(
              language,
              detail.title ?? "Website Style Reference",
              detail.metadata.designSettings,
              detail.metadata.designCaptureContexts,
            )
          : resolveDesignModel(visualEvidence, designMd),
    [
      designMd,
      tokensVisited,
      visualEvidence,
      language,
      detail.title,
      detail.metadata.designSettings,
      detail.metadata.designCaptureContexts,
    ],
  );

  const enrichment = detail.metadata.aiEnrichment;
  const enrichmentAttempts = detail.metadata.aiEnrichmentAttempts ?? 0;
  const leaseExpiry = detail.metadata.aiEnrichmentLeaseExpiresAt
    ? Date.parse(detail.metadata.aiEnrichmentLeaseExpiresAt)
    : Number.NaN;
  const enrichmentLeaseActive =
    detail.metadata.aiEnrichmentState === "running" &&
    Number.isFinite(leaseExpiry) &&
    leaseExpiry > Date.now();
  const canRetryEnrichment =
    enrichment === "unavailable" &&
    enrichmentAttempts < DESIGN_ENRICHMENT_MAX_ATTEMPTS &&
    !enrichmentLeaseActive &&
    (visualEvidence !== undefined || detail.metadata.hasDesignEvidence === true) &&
    detail.document !== null;

  useEffect(() => {
    if (enrichment === "applied") {
      setRetryNotice(null);
    }
  }, [enrichment]);

  function panelFor(tab: ResultTab): string {
    return tab === "design" ? designPanelId : tokensPanelId;
  }

  async function handleRetryEnrichment() {
    if (retryingEnrichment) return;
    setRetryingEnrichment(true);
    setRetryNotice(null);
    try {
      const raw = await retryScrapeEnrichment(detail.id);
      const parsed = enrichmentRetryResponseSchema.safeParse(raw);
      if (!parsed.success) {
        setRetryNotice(labels.enrichmentRetryFailed);
        return;
      }
      if (parsed.data.status === "in-progress") {
        setRetryNotice(labels.enrichmentInProgress);
      } else if (parsed.data.status === "unavailable") {
        setRetryNotice(labels.enrichmentRetryUnavailable);
      }
      await onRefresh?.();
    } catch (error) {
      setRetryNotice(
        error instanceof ScrapeApiError && error.code === "UNAUTHENTICATED"
          ? copy.auth.notice.expiredBody
          : error instanceof Error && error.message
            ? error.message
            : labels.enrichmentRetryFailed,
      );
    } finally {
      setRetryingEnrichment(false);
    }
  }

  if (!designMd && !designModel) {
    return (
      <section className="result design-result" aria-label={labels.sectionLabel}>
        <EmptyState variant="compact">
          <EmptyStateMedia>
            <span className="empty-state__icon">
              <FileTextIcon size={18} aria-hidden="true" />
            </span>
          </EmptyStateMedia>
          <EmptyStateDescription>{labels.documentMissing}</EmptyStateDescription>
        </EmptyState>
      </section>
    );
  }

  const siteName = displaySiteName(detail.domain);

  return (
    <section className="result design-result" aria-label={labels.sectionLabel}>
      <ResultTabs
        value={activeTab}
        items={[
          { value: "design", label: labels.designTab },
          { value: "tokens", label: labels.tokensTab },
        ]}
        onChange={(tab) => {
          setActiveTab(tab);
          if (tab === "tokens") setTokensVisited(true);
        }}
        label={labels.primaryTabListLabel}
        panelId={panelFor}
      />

      <DesignEnrichmentNotice
        enrichment={enrichment}
        enrichmentAttempts={enrichmentAttempts}
        leaseActive={enrichmentLeaseActive}
        canRetry={canRetryEnrichment}
        retrying={retryingEnrichment}
        retryNotice={retryNotice}
        onRetry={() => void handleRetryEnrichment()}
      />

      <div
        id={designPanelId}
        role="tabpanel"
        aria-labelledby={`${designPanelId}-tab`}
        hidden={activeTab !== "design"}
        className="design-result__panel"
      >
        {designMd ? (
          <DocumentSurface
            markdown={designMd}
            filename="DESIGN.md"
            toolbarLabel={labels.toolbarLabel}
            renderedLabel={labels.renderedMode}
            sourceLabel={labels.sourceMode}
            copyLabel={labels.copy}
            copiedLabel={labels.copied}
            downloadLabel={labels.download}
            downloadStartedLabel={labels.downloadStarted}
            copyFailedLabel={labels.copyFailed}
            downloadFailedLabel={labels.downloadFailed}
            action={
              <button
                type="button"
                className="button-secondary button--small document-surface__extra"
                onClick={() => setAgentOpen(true)}
              >
                <TerminalWindowIcon size={15} weight="regular" aria-hidden="true" />
                <span>{labels.implementAgent}</span>
              </button>
            }
          />
        ) : (
          <EmptyState variant="compact">
            <EmptyStateMedia>
              <span className="empty-state__icon">
                <FileTextIcon size={18} aria-hidden="true" />
              </span>
            </EmptyStateMedia>
            <EmptyStateDescription>
              {labels.documentMissing} {labels.documentMissingNote}
            </EmptyStateDescription>
          </EmptyState>
        )}
      </div>

      <div
        id={tokensPanelId}
        role="tabpanel"
        aria-labelledby={`${tokensPanelId}-tab`}
        hidden={activeTab !== "tokens"}
        className="design-result__panel"
      >
        {tokensVisited ? (
          <DesignTokensView model={designModel} canonical={Boolean(language)} />
        ) : null}
      </div>

      {designMd ? (
        <DesignAgentPromptDialog
          open={agentOpen}
          onOpenChange={setAgentOpen}
          siteName={siteName}
          sourceUrl={detail.sourceUrl}
          designMd={designMd}
          enrichment={enrichment}
        />
      ) : null}
    </section>
  );
}

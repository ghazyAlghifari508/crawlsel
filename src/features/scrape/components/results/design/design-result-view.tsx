import { FileTextIcon } from "@phosphor-icons/react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { EmptyState, EmptyStateDescription, EmptyStateMedia } from "~/components/ui/empty-state";
import { nextTabTarget } from "~/components/ui/tab-navigation";
import { useTabIndicator } from "~/components/ui/use-tab-indicator";
import { copy } from "~/config/copy";
import { retryScrapeEnrichment, ScrapeApiError } from "~/features/scrape/services/http/client";
import type { ScrapeDetail } from "~/features/scrape/services/read/detail";
import type { DesignTokenModel } from "~/features/scrape/types/design-model";
import { enrichmentRetryResponseSchema } from "~/features/scrape/types/design-result";
import { DESIGN_ENRICHMENT_MAX_ATTEMPTS } from "~/features/scrape/types/limits";
import { designModelFromEvidence } from "~/features/scrape/utils/design/md-inspector";
import { displaySiteName } from "~/features/scrape/utils/design/site-name";
import { DesignAgentPromptDialog } from "./design-agent-prompt-dialog";
import { DesignEnrichmentNotice } from "./design-enrichment-notice";
import { DesignMdPanel } from "./design-md-panel";
import { DesignTokensView } from "./tokens/design-tokens-view";

type ResultTab = "design" | "tokens";
const RESULT_TABS: readonly ResultTab[] = ["design", "tokens"];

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
  const labels = copy.designResult;
  const [activeTab, setActiveTab] = useState<ResultTab>("design");
  const [agentOpen, setAgentOpen] = useState(false);
  const [retryingEnrichment, setRetryingEnrichment] = useState(false);
  const [retryNotice, setRetryNotice] = useState<string | null>(null);
  const designTabRef = useRef<HTMLButtonElement>(null);
  const tokensTabRef = useRef<HTMLButtonElement>(null);
  const { tabsRef, indicator, animated } = useTabIndicator(activeTab, "data-result-tab");
  const instanceId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const designTabId = `${instanceId}-design-tab`;
  const tokensTabId = `${instanceId}-tokens-tab`;
  const designPanelId = `${instanceId}-design-panel`;
  const tokensPanelId = `${instanceId}-tokens-panel`;

  const designModel = useMemo(
    () => resolveDesignModel(visualEvidence, designMd),
    [designMd, visualEvidence],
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
    visualEvidence !== undefined &&
    detail.document !== null;

  useEffect(() => {
    if (enrichment === "applied") {
      setRetryNotice(null);
    }
  }, [enrichment]);

  function selectTab(next: ResultTab, moveFocus = false) {
    setActiveTab(next);
    if (!moveFocus) return;
    if (next === "design") designTabRef.current?.focus();
    else tokensTabRef.current?.focus();
  }

  function handleTabKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    const next = nextTabTarget(event.key, RESULT_TABS, activeTab);
    if (!next) return;
    event.preventDefault();
    selectTab(next, true);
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
      <div
        ref={tabsRef}
        role="tablist"
        aria-label={labels.primaryTabListLabel}
        className="design-tabs"
      >
        <span
          aria-hidden="true"
          className="design-tabs__indicator"
          data-ready={indicator !== null}
          data-animate={animated}
          style={
            indicator
              ? {
                  width: indicator.width,
                  transform: `translate3d(${indicator.x}px, 0, 0)`,
                }
              : undefined
          }
        />
        <button
          ref={designTabRef}
          id={designTabId}
          type="button"
          role="tab"
          data-result-tab="design"
          aria-selected={activeTab === "design"}
          aria-controls={designPanelId}
          tabIndex={activeTab === "design" ? 0 : -1}
          onClick={() => selectTab("design")}
          onKeyDown={handleTabKeyDown}
          className="design-tabs__tab"
        >
          {labels.designTab}
        </button>
        <button
          ref={tokensTabRef}
          id={tokensTabId}
          type="button"
          role="tab"
          data-result-tab="tokens"
          aria-selected={activeTab === "tokens"}
          aria-controls={tokensPanelId}
          tabIndex={activeTab === "tokens" ? 0 : -1}
          onClick={() => selectTab("tokens")}
          onKeyDown={handleTabKeyDown}
          className="design-tabs__tab"
        >
          {labels.tokensTab}
        </button>
      </div>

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
        aria-labelledby={designTabId}
        hidden={activeTab !== "design"}
        className="design-result__panel"
      >
        {designMd ? (
          <DesignMdPanel designMd={designMd} onImplementAgent={() => setAgentOpen(true)} />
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
        aria-labelledby={tokensTabId}
        hidden={activeTab !== "tokens"}
        className="design-result__panel"
      >
        <DesignTokensView model={designModel} />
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

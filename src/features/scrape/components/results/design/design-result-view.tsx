import { FileTextIcon } from "@phosphor-icons/react";
import { useId, useMemo, useRef, useState } from "react";
import { EmptyState, EmptyStateDescription, EmptyStateMedia } from "~/components/ui/empty-state";
import { copy } from "~/config/copy";
import { retryScrapeEnrichment, ScrapeApiError } from "~/features/scrape/services/http/client";
import type { ScrapeDetail } from "~/features/scrape/services/read/detail";
import type { DesignTokenModel } from "~/features/scrape/types/design-model";
import { enrichmentRetryResponseSchema } from "~/features/scrape/types/design-result";
import { DESIGN_ENRICHMENT_MAX_ATTEMPTS } from "~/features/scrape/types/limits";
import {
  type DesignInspectorModel,
  designModelFromEvidence,
  inspectorFromModel,
  parseDesignMd,
} from "~/features/scrape/utils/design/md-inspector";
import { displaySiteName } from "~/features/scrape/utils/design/site-name";
import {
  type DesignThemeKey,
  designCaptureScopes,
  designThemeNotice,
  designThemeOptions,
  designViewportOptions,
  scopedDesignMd,
  selectedViewIds,
} from "~/features/scrape/utils/design/view-contexts";
import { DesignAgentPromptDialog } from "./design-agent-prompt-dialog";
import { DesignSystemInspector } from "./design-inspector";
import { DesignMdPanel } from "./design-md-panel";

export interface ResolvedInspector {
  model: DesignInspectorModel;
  source: "observed" | "unverified";
  designModel: DesignTokenModel | null;
}

/**
 * Single decision point for what the inspector shows. The archive fallback is
 * explicit and never presented as equivalent to verified evidence.
 */
export function resolveInspector(visualEvidence: unknown, designMd: string): ResolvedInspector {
  const designModel = designModelFromEvidence(visualEvidence, designMd);
  if (designModel) {
    return {
      model: inspectorFromModel(designModel, "observed"),
      source: "observed",
      designModel,
    };
  }
  return {
    model: { ...parseDesignMd(designMd), verification: "unverified" },
    source: "unverified",
    designModel: null,
  };
}

type MobileTab = "inspector" | "design";

const SECTION_ORDER = [
  { key: "overview", label: copy.designResult.sections.overview, href: "#overview" },
  { key: "colors", label: copy.designResult.sections.colors, href: "#colors" },
  { key: "typography", label: copy.designResult.sections.typography, href: "#typography" },
  { key: "spacing", label: copy.designResult.sections.spacing, href: "#spacing" },
  { key: "components", label: copy.designResult.sections.components, href: "#components" },
  { key: "surfaces", label: copy.designResult.sections.surfaces, href: "#surfaces" },
  { key: "elevation", label: copy.designResult.sections.elevation, href: "#elevation" },
  { key: "guidelines", label: copy.designResult.sections.guidelines, href: "#guidelines" },
  { key: "limitations", label: copy.designResult.sections.limitations, href: "#limitations" },
] as const;

function sectionVisible(key: string, model: DesignInspectorModel): boolean {
  switch (key) {
    case "colors":
      return model.colors.length > 0;
    case "typography":
      return model.typography.length > 0 || model.typefaces.length > 0;
    case "spacing":
      return model.spacing.length > 0 || model.radii.length > 0;
    case "components":
      return model.components.length > 0;
    case "surfaces":
      return model.surfaces.length > 0;
    case "elevation":
      return model.elevation.length > 0;
    case "guidelines":
      return model.dos.length > 0 || model.donts.length > 0;
    case "limitations":
      return model.limitations.length > 0;
    default:
      return true;
  }
}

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
  const [agentOpen, setAgentOpen] = useState(false);
  const [mobileTab, setMobileTab] = useState<MobileTab>("inspector");
  const [viewportKey, setViewportKey] = useState<string | null>(null);
  const [themeKey, setThemeKey] = useState<DesignThemeKey | null>(null);
  const [retryingEnrichment, setRetryingEnrichment] = useState(false);
  const [retryNotice, setRetryNotice] = useState<string | null>(null);
  const inspectorTabRef = useRef<HTMLButtonElement>(null);
  const designTabRef = useRef<HTMLButtonElement>(null);
  const instanceId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const inspectorTabId = `${instanceId}-inspector-tab`;
  const designTabId = `${instanceId}-design-tab`;
  const inspectorPanelId = `${instanceId}-inspector-panel`;
  const designPanelId = `${instanceId}-design-panel`;

  const resolved = useMemo(
    () => resolveInspector(visualEvidence, designMd),
    [designMd, visualEvidence],
  );
  const { model, source, designModel } = resolved;
  const viewports = useMemo(() => designViewportOptions(designModel), [designModel]);
  const activeViewport = viewports.some((option) => option.key === viewportKey)
    ? viewportKey
    : (viewports[0]?.key ?? null);
  const themes = useMemo(
    () => designThemeOptions(designModel, activeViewport),
    [designModel, activeViewport],
  );
  const themeNotice = useMemo(
    () => designThemeNotice(designModel, activeViewport),
    [designModel, activeViewport],
  );
  const activeTheme = themeKey && themes.includes(themeKey) ? themeKey : (themes[0] ?? null);
  const viewIds = useMemo(
    () => selectedViewIds(designModel, { viewport: activeViewport, theme: activeTheme }),
    [designModel, activeViewport, activeTheme],
  );
  const contextModel = useMemo(
    () =>
      source === "observed" && designModel && viewIds.length < (designModel.views?.length ?? 0)
        ? inspectorFromModel(designModel, "observed", { viewIds })
        : model,
    [designModel, model, source, viewIds],
  );
  const scopes = useMemo(() => designCaptureScopes(designModel), [designModel]);
  const previewMd = useMemo(
    () =>
      source === "observed"
        ? scopedDesignMd(designMd, scopes, { viewport: activeViewport, theme: activeTheme })
        : undefined,
    [activeTheme, activeViewport, designMd, scopes, source],
  );
  const contextLabel = useMemo(() => {
    const parts: string[] = [];
    const option = viewports.find((entry) => entry.key === activeViewport);
    if (option) parts.push(`${option.label} ${option.detail}`);
    if (activeTheme) {
      parts.push(
        activeTheme === "light" ? copy.designResult.lightTheme : copy.designResult.darkTheme,
      );
    }
    return parts.join(copy.designResult.contextSeparator);
  }, [activeTheme, activeViewport, viewports]);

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

  function selectMobileTab(next: MobileTab) {
    setMobileTab(next);
    if (next === "inspector") inspectorTabRef.current?.focus();
    else designTabRef.current?.focus();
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
      } else if (parsed.data.status === "replay") {
        setRetryNotice(labels.enrichmentApplied);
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

  if (!designMd) {
    return (
      <section className="result design-result" aria-labelledby="result-title">
        <h2 id="result-title" className="result__title">
          DESIGN.md
        </h2>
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
  const navItems = SECTION_ORDER.map((item) => ({
    ...item,
    label: item.key === "guidelines" ? labels.sections.guidelines : item.label,
  })).filter((item) => sectionVisible(item.key, contextModel));

  return (
    <section className="result design-result" aria-label={labels.sectionLabel}>
      <nav aria-label={labels.sectionNavLabel} className="design-result__nav">
        {navItems.map((item) => (
          <a key={item.key} href={item.href} className="design-result__nav-link">
            {item.label}
          </a>
        ))}
      </nav>

      <div
        role="tablist"
        aria-label={labels.mobileTabListLabel}
        className="design-result__mobile-tabs"
      >
        <button
          ref={inspectorTabRef}
          id={inspectorTabId}
          type="button"
          role="tab"
          aria-selected={mobileTab === "inspector"}
          aria-controls={inspectorPanelId}
          tabIndex={mobileTab === "inspector" ? 0 : -1}
          onClick={() => setMobileTab("inspector")}
          onKeyDown={(event) => {
            if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
              event.preventDefault();
              selectMobileTab("design");
            }
          }}
          className={`design-result__mobile-tab${mobileTab === "inspector" ? " design-result__mobile-tab--selected" : ""}`}
        >
          {labels.inspectorTab}
        </button>
        <button
          ref={designTabRef}
          id={designTabId}
          type="button"
          role="tab"
          aria-selected={mobileTab === "design"}
          aria-controls={designPanelId}
          tabIndex={mobileTab === "design" ? 0 : -1}
          onClick={() => setMobileTab("design")}
          onKeyDown={(event) => {
            if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
              event.preventDefault();
              selectMobileTab("inspector");
            }
          }}
          className={`design-result__mobile-tab${mobileTab === "design" ? " design-result__mobile-tab--selected" : ""}`}
        >
          {labels.designTab}
        </button>
      </div>

      <div className="design-result__grid">
        <div
          id={inspectorPanelId}
          role="tabpanel"
          aria-labelledby={inspectorTabId}
          className={`design-result__pane${mobileTab !== "inspector" ? " design-result__pane--mobile-hidden" : ""}`}
        >
          <DesignSystemInspector
            siteName={siteName}
            sourceUrl={detail.sourceUrl}
            model={contextModel}
            contextLabel={contextLabel || undefined}
          />
        </div>
        <div
          id={designPanelId}
          role="tabpanel"
          aria-labelledby={designTabId}
          className={`design-result__pane design-result__pane--document${mobileTab !== "design" ? " design-result__pane--mobile-hidden" : ""}`}
        >
          <DesignMdPanel
            designMd={designMd}
            previewMd={previewMd}
            enrichment={enrichment}
            enrichmentDetail={detail.metadata.aiEnrichmentDetail}
            enrichmentAttempts={enrichmentAttempts}
            canRetryEnrichment={canRetryEnrichment}
            isRetryingEnrichment={retryingEnrichment}
            retryNotice={retryNotice}
            onRetryEnrichment={handleRetryEnrichment}
            onImplementAgent={() => setAgentOpen(true)}
            inspectorSource={source}
            viewports={viewports}
            viewport={activeViewport}
            onViewportChange={setViewportKey}
            themes={themes}
            theme={activeTheme}
            onThemeChange={setThemeKey}
            themeNotice={themeNotice}
          />
        </div>
      </div>

      <DesignAgentPromptDialog
        open={agentOpen}
        onOpenChange={setAgentOpen}
        siteName={siteName}
        sourceUrl={detail.sourceUrl}
        designMd={designMd}
        enrichment={enrichment}
      />
    </section>
  );
}

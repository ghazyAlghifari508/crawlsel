import { PageContainer } from "~/components/ui/page-container";
import { copy } from "~/config/copy";
import type { WorkspaceBillingSnapshot } from "~/features/billing/types";
import type { ScrapeModeInfo } from "~/features/scrape/types/modes";
import type { AdvancedParameterGroup, AnySettings } from "~/features/scrape/types/parameter-spec";
import type { ScrapeMode } from "~/features/scrape/types/status";
import { ModeSwitcher } from "./mode-switcher";
import { WorkspaceForm } from "./workspace-form";

export function WorkspaceView({
  modes,
  mode,
  onModeChange,
  groups,
  available,
  maxDesignViews,
  billing = null,
  authenticated = true,
  onUnauthenticated,
  initialUrl,
  initialSettings,
}: {
  modes: readonly ScrapeModeInfo[];
  mode: ScrapeMode;
  onModeChange: (mode: ScrapeMode) => void;
  groups: ReadonlyArray<AdvancedParameterGroup>;
  available: boolean;
  maxDesignViews: number;
  billing?: WorkspaceBillingSnapshot | null;
  authenticated?: boolean;
  onUnauthenticated?: () => Promise<void> | void;
  initialUrl?: string;
  initialSettings?: Partial<AnySettings>;
}) {
  return (
    <section className="workspace">
      <PageContainer>
        <div className="workspace__intro">
          <p className="eyebrow">{copy.workspace.eyebrow}</p>
          <h1 className="type-heading-lg">
            {copy.workspace.headingLead}{" "}
            <em className="type-emphasis">{copy.workspace.headingEmphasis}</em>{" "}
            {copy.workspace.headingTail}
          </h1>
          <p className="type-body workspace__lead">{copy.workspace.lead}</p>
        </div>
        <div className="workspace__panel">
          <ModeSwitcher modes={modes} activeMode={mode} onModeChange={onModeChange} />
          <div id="extraction-panel" role="tabpanel" aria-labelledby={`${mode}-tab`}>
            <WorkspaceForm
              mode={mode}
              groups={groups}
              available={available}
              maxDesignViews={maxDesignViews}
              billing={billing}
              authenticated={authenticated}
              onUnauthenticated={onUnauthenticated}
              header={null}
              initialUrl={initialUrl}
              initialSettings={initialSettings}
            />
          </div>
        </div>
      </PageContainer>
    </section>
  );
}

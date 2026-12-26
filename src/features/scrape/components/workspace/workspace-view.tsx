import { copy } from "~/config/copy";
import type { WorkspaceBillingSnapshot } from "~/features/billing/types";
import { COMPOSER_FIRST_MODE } from "~/features/scrape/components/composer/composer-config";
import { ComposerTabs } from "~/features/scrape/components/composer/composer-tabs";
import { useComposerFocusContour } from "~/features/scrape/components/composer/use-composer-focus-contour";
import type { AdvancedParameterGroup, AnySettings } from "~/features/scrape/types/parameter-spec";
import type { ScrapeMode } from "~/features/scrape/types/status";
import { WorkspaceForm } from "./workspace-form";

export function WorkspaceView({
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
  resetVersion = 0,
}: {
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
  resetVersion?: number;
}) {
  const { keyboardFocus, focusProps } = useComposerFocusContour();
  return (
    <section className="workspace">
      <div className="workspace__inner">
        <h1 className="workspace__title">{copy.workspace.heading}</h1>
        <div
          className="composer composer--workspace"
          data-first-active={mode === COMPOSER_FIRST_MODE ? "true" : "false"}
          data-keyboard-focus={keyboardFocus ? "true" : "false"}
          {...focusProps}
        >
          <ComposerTabs
            mode={mode}
            panelId="extraction-panel"
            idPrefix="workspace"
            onModeChange={onModeChange}
          />
          <WorkspaceForm
            mode={mode}
            groups={groups}
            available={available}
            maxDesignViews={maxDesignViews}
            billing={billing}
            authenticated={authenticated}
            onUnauthenticated={onUnauthenticated}
            initialUrl={initialUrl}
            initialSettings={initialSettings}
            resetVersion={resetVersion}
            panelId="extraction-panel"
          />
        </div>
      </div>
    </section>
  );
}

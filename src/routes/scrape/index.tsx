import { createFileRoute } from "@tanstack/react-router";
import { copy } from "~/config/copy";
import { WorkspaceView } from "~/features/scrape/components/workspace/workspace-view";
import { useWorkspaceMode } from "~/features/scrape/hooks/use-workspace-mode";
import { loadWorkspaceModes } from "~/features/scrape/services/server/workspace";
import { ADVANCED_PARAMETER_GROUPS } from "~/features/scrape/services/workspace/parameter-groups";
import { SCRAPE_LIMITS } from "~/features/scrape/types/limits";
import { isModeAvailable } from "~/features/scrape/types/modes";

export const Route = createFileRoute("/scrape/")({
  head: () => ({
    meta: [
      { title: copy.workspace.metaTitle },
      { name: "description", content: copy.workspace.metaDescription },
    ],
  }),
  loader: async () => loadWorkspaceModes(),
  component: WorkspacePage,
});

function WorkspacePage() {
  const { mode, setMode } = useWorkspaceMode();
  const modes = Route.useLoaderData();
  return (
    <WorkspaceView
      modes={modes}
      mode={mode}
      onModeChange={setMode}
      groups={ADVANCED_PARAMETER_GROUPS[mode]}
      available={isModeAvailable(mode, modes)}
      maxDesignViews={SCRAPE_LIMITS.designViews}
    />
  );
}

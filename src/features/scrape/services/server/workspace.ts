import { createServerFn } from "@tanstack/react-start";
import { createProductionHandlerRegistry } from "~/features/scrape/services/server/production-registry";
import { registeredModeRegistrations } from "~/features/scrape/services/workspace/mode-availability";
import { describeScrapeModes, type ScrapeModeInfo } from "~/features/scrape/types/modes";

/**
 * Mode availability for the workspace comes from the same production registry
 * the submission route checks, so the UI can never promise a mode the server
 * would reject. No session is required to inspect the workspace.
 */
export const loadWorkspaceModes = createServerFn({ method: "GET" }).handler(
  async (): Promise<ScrapeModeInfo[]> =>
    describeScrapeModes(registeredModeRegistrations(createProductionHandlerRegistry())),
);

import handler, { createServerEntry } from "@tanstack/react-start/server-entry";
import { getServerEnv } from "~/config/env.server";
import { createLogger } from "~/lib/logger";

getServerEnv();
createLogger({ bindings: { process: "web" } }).info("web server starting");

export default createServerEntry({
  fetch(request) {
    return handler.fetch(request);
  },
});

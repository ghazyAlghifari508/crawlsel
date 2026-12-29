import { createStartHandler, defaultStreamHandler } from "@tanstack/react-start/server";
import { createServerEntry } from "@tanstack/react-start/server-entry";
import { getServerEnv } from "~/config/env.server";
import { createLogger } from "~/lib/logger";

const env = getServerEnv();
const logger = createLogger({ level: env.LOG_LEVEL, bindings: { process: "web" } });
logger.info("web server starting");

const handleRequest = createStartHandler(defaultStreamHandler);

export default createServerEntry({
  async fetch(request, options) {
    try {
      return await handleRequest(request, options);
    } catch (error) {
      // Start disposes pending SSR/RPC responses and rethrows the request's
      // abort reason. Only handle that exact disconnect at the HTTP boundary.
      if (request.signal.aborted && error === request.signal.reason) {
        logger.debug("HTTP client disconnected", { method: request.method });
        return new Response(null, { status: 499 });
      }
      throw error;
    }
  },
});

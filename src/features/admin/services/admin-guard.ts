import { createMiddleware } from "@tanstack/react-start";
import { setResponseStatus } from "@tanstack/react-start/server";
import { requireRequestAdmin } from "~/features/admin/auth.server";
import { toClientSafeFailure } from "~/features/admin/services/guard-failure";
import { createLogger } from "~/lib/logger";

const logger = createLogger({ bindings: { area: "admin" } });

/**
 * Authorizes the caller before input validation or any handler code runs, and
 * keeps internal failure details away from the response.
 */
export const adminOnly = createMiddleware({ type: "function" }).server(async ({ next }) => {
  try {
    await requireRequestAdmin();
    return await next();
  } catch (error) {
    const failure = toClientSafeFailure(error);
    if (failure.status === 500 && error instanceof Error) {
      // The cause holds the driver message without query parameters.
      logger.error("admin.request_failed", {
        detail: error.cause instanceof Error ? error.cause.message : error.name,
      });
    }
    setResponseStatus(failure.status);
    throw failure.error;
  }
});

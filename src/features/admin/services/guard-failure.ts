import { z } from "zod";
import { AuthenticationError, ForbiddenError } from "~/lib/errors";

export interface ClientSafeFailure {
  status: 400 | 401 | 403 | 500;
  error: Error;
}

/**
 * Server function errors are serialized to the caller, so only the access
 * outcomes keep their message; everything else is replaced.
 */
export function toClientSafeFailure(error: unknown): ClientSafeFailure {
  if (error instanceof AuthenticationError) return { status: 401, error };
  if (error instanceof ForbiddenError) return { status: 403, error };
  if (error instanceof z.ZodError) {
    return { status: 400, error: new Error("The request input is not valid.") };
  }
  return { status: 500, error: new Error("The request could not be processed.") };
}

import { PaymentError } from "~/features/payments/types";
import {
  AuthenticationError,
  ExtractionError,
  ForbiddenError,
  httpStatusForErrorCode,
} from "~/lib/errors";

interface ApiErrorBody {
  error: string;
  code: string;
  requiredCredits?: number;
  availableCredits?: number;
  limit?: number;
  requested?: number;
  plan?: string;
}

/** One error envelope for every extraction route; never includes stack traces. */
export function apiErrorResponse(error: unknown): Response {
  if (error instanceof AuthenticationError) {
    return Response.json(
      { error: "Sign in to continue.", code: "UNAUTHENTICATED" } satisfies ApiErrorBody,
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (error instanceof ForbiddenError) {
    return Response.json({ error: error.message, code: error.code } satisfies ApiErrorBody, {
      status: 403,
      headers: { "Cache-Control": "no-store" },
    });
  }
  if (error instanceof PaymentError) {
    return Response.json({ error: error.message, code: error.code } satisfies ApiErrorBody, {
      status: error.status,
      headers: { "Cache-Control": "no-store" },
    });
  }
  if (error instanceof ExtractionError) {
    const body: ApiErrorBody = {
      error: error.message,
      code: error.code,
      ...(error.requiredCredits !== undefined ? { requiredCredits: error.requiredCredits } : {}),
      ...(error.availableCredits !== undefined ? { availableCredits: error.availableCredits } : {}),
      ...(error.limit !== undefined ? { limit: error.limit } : {}),
      ...(error.requested !== undefined ? { requested: error.requested } : {}),
      ...(error.plan !== undefined ? { plan: error.plan } : {}),
    };
    return Response.json(body, {
      status: httpStatusForErrorCode(error.code),
      headers: { "Cache-Control": "no-store" },
    });
  }
  return Response.json(
    {
      error: "The request could not be processed.",
      code: "UNEXPECTED_ERROR",
    } satisfies ApiErrorBody,
    { status: 500, headers: { "Cache-Control": "no-store" } },
  );
}

export function apiJsonResponse(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/** Rejects unsupported methods without rendering pages or running mutations. */
export function methodNotAllowedResponse(allow: string): Response {
  return Response.json(
    { error: "Method not allowed.", code: "METHOD_NOT_ALLOWED" } satisfies ApiErrorBody,
    {
      status: 405,
      headers: { Allow: allow, "Cache-Control": "no-store" },
    },
  );
}

/** Reads a JSON body with the shared request byte cap; oversized input is rejected. */
export async function readJsonBody(request: Request, maxBytes: number): Promise<unknown> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new ExtractionError("INVALID_REQUEST", "Request body is too large.");
  }
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > maxBytes) {
    throw new ExtractionError("INVALID_REQUEST", "Request body is too large.");
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ExtractionError("INVALID_REQUEST", "Request body must be JSON.");
  }
}

import { ExtractionError } from "~/lib/errors";
import { ImageValidationError } from "./validate-image";

export interface ItemFailure {
  failureCode: string;
  httpStatus: number | null;
  message: string;
  retryAfterSeconds?: number;
  rateLimitOrigin?: boolean;
  stopFurtherFetch?: boolean;
}

function stableMessage(error: ExtractionError, stage: "fetch" | "validation" | "storage"): string {
  if (stage === "storage") return error.message || "The image could not be stored.";
  if (stage === "validation") return error.message || "Image content could not be verified.";
  return error.message || "The image resource could not be retrieved.";
}

/**
 * Maps a retrieval, validation or storage failure to the deterministic
 * per-resource failure code persisted on the scrape_images row. Raw exception
 * messages never reach the persisted record unless they are typed errors.
 */
export function describeItemFailure(
  error: unknown,
  stage: "fetch" | "validation" | "storage",
  observedStatus: number | null,
): ItemFailure {
  if (error instanceof ImageValidationError) {
    return {
      failureCode: error.assetCode,
      httpStatus: observedStatus,
      message: error.message,
    };
  }
  if (error instanceof ExtractionError) {
    if (error.failureReason === "asset-too-large") {
      return {
        failureCode: "IMAGE_TOO_LARGE",
        httpStatus: observedStatus,
        message: "Image exceeds the allowed size limit.",
      };
    }
    return {
      failureCode: stage === "storage" ? "STORAGE_FAILED" : error.code,
      httpStatus: error.httpStatus ?? observedStatus,
      message: stableMessage(error, stage),
      ...(error.retryAfterSeconds === undefined
        ? {}
        : { retryAfterSeconds: error.retryAfterSeconds }),
      ...(stage === "fetch" && error.httpStatus === 429 ? { rateLimitOrigin: true } : {}),
      ...(stage === "storage" ? { stopFurtherFetch: true } : {}),
    };
  }
  if (stage === "validation") {
    return {
      failureCode: "INVALID_IMAGE",
      httpStatus: observedStatus,
      message: "Image content could not be verified.",
    };
  }
  if (stage === "storage") {
    return {
      failureCode: "STORAGE_FAILED",
      httpStatus: observedStatus,
      message: "The image could not be stored.",
      stopFurtherFetch: true,
    };
  }
  return {
    failureCode: "NETWORK_FAILURE",
    httpStatus: observedStatus,
    message: "The image resource could not be retrieved.",
  };
}

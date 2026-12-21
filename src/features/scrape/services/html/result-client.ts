import { ScrapeApiError } from "~/features/scrape/services/http/client";
import { artifactUrl } from "~/features/scrape/utils/artifact-url";

/**
 * Browser-side loaders for the owner-scoped HTML result artifacts. Every
 * response is checked for status and MIME type before its text is trusted.
 */

function previewDocumentUrl(scrapeId: string): string {
  return `/api/scrape/${encodeURIComponent(scrapeId)}/preview`;
}

async function readHtmlError(response: Response, fallback: string): Promise<ScrapeApiError> {
  let code = `HTTP_${response.status}`;
  let message = fallback;
  try {
    const body: unknown = await response.json();
    if (typeof body === "object" && body !== null) {
      const errorField = Reflect.get(body, "error");
      const codeField = Reflect.get(body, "code");
      if (typeof codeField === "string" && codeField.trim().length > 0) {
        code = codeField;
      }
      if (typeof errorField === "string" && errorField.trim().length > 0) {
        message = errorField;
      }
    }
  } catch {
    // Fall through to the authored fallback when the body is not JSON.
  }
  if (response.status === 401 && code === "HTTP_401") {
    code = "UNAUTHENTICATED";
  }
  return new ScrapeApiError(message, code, response.status);
}

async function readHtmlResponse(response: Response, fallback: string): Promise<string> {
  if (!response.ok) {
    throw await readHtmlError(response, fallback);
  }
  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.startsWith("text/html")) {
    throw new Error("The server response was not an HTML document.");
  }
  return response.text();
}

export async function fetchPreviewDocument(
  scrapeId: string,
  signal?: AbortSignal,
): Promise<string> {
  const response = await fetch(previewDocumentUrl(scrapeId), {
    headers: { Accept: "text/html" },
    ...(signal ? { signal } : {}),
  });
  return readHtmlResponse(response, "The safe preview could not be loaded.");
}

export async function fetchSourceDocument(
  scrapeId: string,
  artifactId: string,
  signal?: AbortSignal,
): Promise<string> {
  const response = await fetch(artifactUrl(scrapeId, artifactId), {
    headers: { Accept: "text/html" },
    ...(signal ? { signal } : {}),
  });
  return readHtmlResponse(response, "The extracted HTML source could not be loaded.");
}

/**
 * Browser-side loaders for the owner-scoped HTML result artifacts. Every
 * response is checked for status and MIME type before its text is trusted.
 */

export function artifactUrl(
  scrapeId: string,
  artifactId: string,
  options: { download?: boolean } = {},
): string {
  const base = `/api/scrape/${encodeURIComponent(scrapeId)}/artifact/${encodeURIComponent(artifactId)}`;
  return options.download ? `${base}?download=1` : base;
}

function previewDocumentUrl(scrapeId: string): string {
  return `/api/scrape/${encodeURIComponent(scrapeId)}/preview`;
}

async function errorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (typeof body === "object" && body !== null) {
      const message = Reflect.get(body, "error");
      if (typeof message === "string" && message.trim().length > 0) {
        return message;
      }
    }
  } catch {
    // Fall through to the authored fallback when the body is not JSON.
  }
  return fallback;
}

async function readHtmlResponse(response: Response, fallback: string): Promise<string> {
  if (!response.ok) {
    throw new Error(await errorMessage(response, fallback));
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

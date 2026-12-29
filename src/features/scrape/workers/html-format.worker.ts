import { formatHtmlSource, type HtmlFormatResult } from "~/features/scrape/utils/html-format";

interface FormatRequestMessage {
  id: number;
  html: string;
}

export interface FormatResponseMessage {
  id: number;
  result: HtmlFormatResult;
}

function isFormatRequest(value: unknown): value is FormatRequestMessage {
  if (typeof value !== "object" || value === null) return false;
  const id = Reflect.get(value, "id");
  const html = Reflect.get(value, "html");
  return typeof id === "number" && Number.isFinite(id) && typeof html === "string";
}

// Same-origin module worker: never executes extracted HTML, touches the DOM,
// or performs network requests.
globalThis.addEventListener("message", (event: MessageEvent<unknown>) => {
  if (!isFormatRequest(event.data)) return;
  const result = formatHtmlSource(event.data.html);
  const response: FormatResponseMessage = { id: event.data.id, result };
  globalThis.postMessage(response);
});

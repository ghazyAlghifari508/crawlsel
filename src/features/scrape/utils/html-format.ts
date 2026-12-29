import { type HtmlBeautifyOptions, html_beautify } from "js-beautify/js/lib/beautify-html.js";
import { SCRAPE_HTML_FORMAT_MAX_BYTES } from "~/features/scrape/types/limits";

export type HtmlFormatFailureReason = "timeout" | "error" | "unavailable";
export type HtmlFormatSkipReason = "too-large";

export type HtmlFormatResult =
  | {
      status: "formatted";
      html: string;
      durationMs: number;
      originalBytes: number;
      formattedBytes: number;
    }
  | {
      status: "skipped";
      reason: HtmlFormatSkipReason;
      originalBytes: number;
    }
  | {
      status: "failed";
      reason: HtmlFormatFailureReason;
      originalBytes: number;
    };

const HTML_FORMAT_OPTIONS: HtmlBeautifyOptions = {
  indent_size: 2,
  indent_char: " ",
  indent_with_tabs: false,
  eol: "\n",
  end_with_newline: false,
  preserve_newlines: true,
  max_preserve_newlines: 2,
  wrap_line_length: 0,
  indent_inner_html: true,
  indent_body_inner_html: true,
  indent_head_inner_html: true,
  indent_scripts: "normal",
  extra_liners: [],
  content_unformatted: ["pre", "textarea"],
  unformatted: [],
  space_before_self_closing_tag: false,
};

const utf8Encoder = new TextEncoder();

function utf8ByteLength(value: string): number {
  return utf8Encoder.encode(value).byteLength;
}

/**
 * Formats extracted HTML for read-only source inspection without mutating or
 * executing the original artifact. Uses js-beautify's tolerant tokenizer/tag
 * stack (including embedded CSS and JS formatting) and preserves whitespace-
 * sensitive `<pre>` and `<textarea>` contents as well as inline element flow.
 */
export function formatHtmlSource(
  sourceHtml: string,
  options: { maxBytes?: number } = {},
): HtmlFormatResult {
  const originalBytes = utf8ByteLength(sourceHtml);
  const maxBytes = options.maxBytes ?? SCRAPE_HTML_FORMAT_MAX_BYTES;
  if (originalBytes > maxBytes) {
    return { status: "skipped", reason: "too-large", originalBytes };
  }
  if (sourceHtml.length === 0) {
    return {
      status: "formatted",
      html: "",
      durationMs: 0,
      originalBytes: 0,
      formattedBytes: 0,
    };
  }
  const startedAt = performance.now();
  try {
    const formatted = html_beautify(sourceHtml, HTML_FORMAT_OPTIONS);
    if (sourceHtml.trim().length > 0 && formatted.trim().length === 0) {
      return { status: "failed", reason: "error", originalBytes };
    }
    return {
      status: "formatted",
      html: formatted,
      durationMs: Math.round((performance.now() - startedAt) * 10) / 10,
      originalBytes,
      formattedBytes: utf8ByteLength(formatted),
    };
  } catch {
    return { status: "failed", reason: "error", originalBytes };
  }
}

import type { Page } from "playwright";
import { SCRAPE_ARTIFACT_LIMITS } from "~/features/scrape/types/limits";

// Reference-adapted bounded DOM preparation helpers. In-page functions stay
// self-contained because Playwright serializes their source.

const MAX_IFRAMES = 10;

export interface InlineIframesOptions {
  includeIframes?: boolean;
  maxFrames?: number;
  maxBytes?: number;
  onSkip?: (reason: "cross-origin" | "too-large" | "inaccessible") => void;
}

export interface InlineIframesResult {
  html: string;
  inlined: number;
  skipped: number;
}

/**
 * Serializes live CSSOM rules, canvas snapshots, form state and resolved image
 * sources before `page.content()`, so JavaScript-rendered UI survives in the
 * extracted markup.
 */
export async function prepareRenderedDom(page: Page): Promise<void> {
  await page
    .evaluate(() => {
      for (const style of document.querySelectorAll("style")) {
        try {
          if (!style.textContent?.trim() && style.sheet && style.sheet.cssRules.length > 0) {
            const rules = Array.from(style.sheet.cssRules)
              .map((rule) => rule.cssText)
              .join("\n");
            if (rules) style.textContent = rules;
          }
        } catch {
          // A cross-origin or unreadable stylesheet is left untouched.
        }
      }
      // Constructed stylesheets are invisible to serialization; materialize them
      // after every other sheet, which is where they cascade.
      const adopted = Array.from(document.adoptedStyleSheets)
        .filter((sheet) => !sheet.disabled)
        .flatMap((sheet) => Array.from(sheet.cssRules, (rule) => rule.cssText))
        .join("\n");
      if (adopted) {
        const style = document.createElement("style");
        style.setAttribute("data-crawlsel-adopted", "");
        style.textContent = adopted;
        document.body?.append(style);
      }
      for (const canvas of document.querySelectorAll("canvas")) {
        try {
          if (canvas.width > 0 && canvas.height > 0 && !canvas.style.backgroundImage) {
            const dataUrl = canvas.toDataURL("image/png");
            if (dataUrl && dataUrl.length > 64 && dataUrl !== "data:,") {
              canvas.setAttribute("data-crawlsel-canvas", "snapshot");
              canvas.style.backgroundImage = `url("${dataUrl}")`;
              canvas.style.backgroundSize = canvas.style.backgroundSize || "contain";
              canvas.style.backgroundPosition = canvas.style.backgroundPosition || "center";
              canvas.style.backgroundRepeat = "no-repeat";
            }
          }
        } catch {
          // A tainted or unreadable canvas is left untouched.
        }
      }
      for (const input of document.querySelectorAll("input")) {
        try {
          const type = (input.type || "text").toLowerCase();
          if (type === "radio" || type === "checkbox") {
            if (input.checked) input.setAttribute("checked", "");
            else input.removeAttribute("checked");
          } else if (input.value !== undefined && input.value !== null) {
            input.setAttribute("value", input.value);
          }
        } catch {
          // Best-effort state synchronization.
        }
      }
      for (const select of document.querySelectorAll("select")) {
        try {
          for (const option of select.options) {
            if (option.selected) option.setAttribute("selected", "");
            else option.removeAttribute("selected");
          }
        } catch {
          // Best-effort state synchronization.
        }
      }
      for (const textarea of document.querySelectorAll("textarea")) {
        try {
          if (textarea.value) textarea.textContent = textarea.value;
        } catch {
          // Best-effort state synchronization.
        }
      }
      for (const img of document.querySelectorAll("img")) {
        try {
          if (img.currentSrc && img.getAttribute("src") !== img.currentSrc) {
            img.setAttribute("src", img.currentSrc);
          }
        } catch {
          // Best-effort source synchronization.
        }
      }
    })
    .catch(() => undefined);
}

/**
 * Inlines same-origin iframe documents as escaped `srcdoc` attributes when the
 * request opts in. Cross-origin, oversized and inaccessible frames are skipped
 * and reported rather than bypassing the capture guards.
 */
export async function inlineIframes(
  page: Page,
  html: string,
  options: InlineIframesOptions = {},
): Promise<InlineIframesResult> {
  if (!options.includeIframes) {
    return { html, inlined: 0, skipped: 0 };
  }
  let pageOrigin: string;
  try {
    pageOrigin = new URL(page.url()).origin;
  } catch {
    return { html, inlined: 0, skipped: 0 };
  }
  if (!pageOrigin || pageOrigin === "null") {
    return { html, inlined: 0, skipped: 0 };
  }

  const maxFrames = Math.min(options.maxFrames ?? MAX_IFRAMES, MAX_IFRAMES);
  const maxBytes = options.maxBytes ?? Math.floor(SCRAPE_ARTIFACT_LIMITS.html / 10);
  let output = html;
  let inlined = 0;
  let skipped = 0;

  for (const frame of page.frames().slice(1, maxFrames + 1)) {
    if (inlined >= maxFrames) break;
    try {
      let frameOrigin: string;
      try {
        frameOrigin = new URL(frame.url()).origin;
      } catch {
        skipped += 1;
        options.onSkip?.("inaccessible");
        continue;
      }
      if (!frameOrigin || frameOrigin === "null" || frameOrigin !== pageOrigin) {
        skipped += 1;
        options.onSkip?.("cross-origin");
        continue;
      }
      const content = await frame.content();
      if (Buffer.byteLength(content, "utf8") > maxBytes) {
        skipped += 1;
        options.onSkip?.("too-large");
        continue;
      }
      const element = await frame.frameElement();
      const original = await element.evaluate((node) =>
        node instanceof Element ? node.outerHTML : "",
      );
      if (!original || !/<iframe\b/i.test(original)) {
        skipped += 1;
        options.onSkip?.("inaccessible");
        continue;
      }
      const escaped = content.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
      const captured = original
        .replace(/\s(?:src|srcdoc)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
        .replace(/<iframe\b/i, `<iframe srcdoc="${escaped}"`);
      const matchIndex = output.indexOf(original);
      if (matchIndex === -1) {
        skipped += 1;
        options.onSkip?.("inaccessible");
        continue;
      }
      output = output.slice(0, matchIndex) + captured + output.slice(matchIndex + original.length);
      inlined += 1;
    } catch {
      skipped += 1;
      options.onSkip?.("inaccessible");
    }
  }
  return { html: output, inlined, skipped };
}

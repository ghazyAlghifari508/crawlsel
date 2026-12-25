/** @registry part-of="knowns-core" (trimmed to the FAQ dependency closure) */
import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";

/** Join class names and resolve Tailwind conflicts, so the last class wins. */
export function cn(...classes: Parameters<typeof clsx>) {
  return twMerge(clsx(...classes));
}

/** Shared focus ring for interactive elements. */
export const focusRing =
  "focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/**
 * Put text on the clipboard. Uses the async Clipboard API where the page allows it (HTTPS or localhost), and
 * falls back to a hidden textarea + execCommand("copy") on plain-HTTP pages and older browsers, where
 * navigator.clipboard is missing. Rejects when both fail, so callers keep their "blocked" branch.
 */
export async function writeClipboard(text: string): Promise<void> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      /* permission denied or not focused: try the fallback */
    }
  }
  if (typeof document === "undefined") throw new Error("clipboard unavailable");
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.cssText =
    "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none";
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  document.body.appendChild(area);
  area.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } finally {
    area.remove();
    active?.focus?.({ preventScroll: true });
  }
  if (!ok) throw new Error("clipboard unavailable");
}

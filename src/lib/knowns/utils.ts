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

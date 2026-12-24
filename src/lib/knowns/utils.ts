/** @registry part-of="knowns-core" (trimmed to the Aurora dependency closure) */
import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";

/** Join class names and resolve Tailwind conflicts, so the last class wins. */
export function cn(...classes: Parameters<typeof clsx>) {
  return twMerge(clsx(...classes));
}

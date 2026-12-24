import type { CSSProperties } from "react";
import type { ShowcaseBox } from "./showcase-data";

/** CSS custom properties used by the showcase choreography. */
export type ShowcaseStyle = CSSProperties & Record<`--${string}`, string | number>;

export function timingStyle(delaySeconds: number): ShowcaseStyle {
  return { "--delay": `${delaySeconds}s` };
}

export function boxStyle(box: ShowcaseBox): ShowcaseStyle {
  return {
    left: `${box.x}%`,
    top: `${box.y}%`,
    width: `${box.w}%`,
    height: `${box.h}%`,
  };
}

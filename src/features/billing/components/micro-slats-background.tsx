import { useEffect, useState } from "react";
import MicroSlats, { type MicroSlatsProps } from "~/components/ui/react-bits/micro-slats";

/**
 * UI-16 baseline configuration supplied for the pricing outer card. Kept as
 * one typed object so the props stay stable across pricing re-renders and the
 * MicroSlats introduction does not restart when the billing interval changes.
 */
const PRICING_MICRO_SLATS_CONFIG = {
  preset: "swell",
  color: "#A855F7",
  glintColor: "#ffffff",
  backgroundColor: "#0b0b0c",
  slatWidth: 10,
  slatHeight: 25,
  gap: 3,
  roundness: 0.75,
  interactive: true,
  cursorStrength: 1,
  cursorSize: 40,
  swirl: 0,
  trail: 1.4,
  lean: 0,
  intro: true,
  scale: 1.5,
  speed: 0.6,
  direction: 250,
  chop: 0.55,
  stretch: 0,
  glint: 0.7,
  contrast: 1.25,
  perspective: 0.55,
  fog: 0.55,
  introDuration: 1.5,
  paused: false,
} as const satisfies MicroSlatsProps;

function canRenderMicroSlats(): boolean {
  if (typeof window === "undefined" || typeof WebGL2RenderingContext === "undefined") {
    return false;
  }
  try {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("webgl2");
    context?.getExtension("WEBGL_lose_context")?.loseContext();
    return context !== null;
  } catch {
    return false;
  }
}

/**
 * Browser-only rendering boundary for the official WebGL MicroSlats
 * background. Rendering after mount keeps SSR deterministic and avoids a
 * hydration mismatch; unsupported browsers keep the outer card's dark surface.
 */
export function MicroSlatsBackground() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setReady(canRenderMicroSlats());
  }, []);

  if (!ready) return null;

  return <MicroSlats {...PRICING_MICRO_SLATS_CONFIG} />;
}

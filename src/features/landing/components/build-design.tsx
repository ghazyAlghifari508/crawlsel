import { useRef } from "react";
import { useBuildIllustration } from "../hooks/use-build-illustration";
import { DESIGN_OWN, DESIGN_REFERENCE } from "./build-your-own-data";
import type { ShowcaseStyle } from "./showcase-style";

/**
 * Design reconstruction motion: the original Northlight editorial interface
 * separates its heading, photograph, CTA and palette, then recomposes them
 * into a new Tidewater layout. The same heading, image frame and button travel
 * between compositions; no editor controls or extraction jobs are implied.
 */
export function BuildDesign() {
  const rootRef = useRef<HTMLDivElement>(null);
  const live = useBuildIllustration(rootRef);
  const { content } = DESIGN_OWN;
  const stageStyle: ShowcaseStyle = {
    "--orig-button-radius": DESIGN_REFERENCE.radius,
  };

  return (
    <div
      ref={rootRef}
      className="build-ill build-design"
      data-live={live ? "true" : "false"}
      aria-hidden="true"
    >
      <div className="build-design__scene" style={stageStyle}>
        <div className="build-design__surface" />

        <div className="build-design__guides">
          <span className="build-design__guide build-design__guide--vertical" />
          <span className="build-design__guide build-design__guide--horizontal" />
        </div>

        <div className="build-design__photo">
          <img
            className="build-design__photo-ref"
            src={content.image.src}
            width={content.image.width}
            height={content.image.height}
            alt=""
            loading="lazy"
            decoding="async"
          />
          <img
            className="build-design__photo-own"
            src={content.ownImage.src}
            width={content.ownImage.width}
            height={content.ownImage.height}
            alt=""
            loading="lazy"
            decoding="async"
          />
        </div>

        <span className="build-design__kicker">{content.kicker}</span>

        <span className="build-design__type-label">{DESIGN_REFERENCE.display}</span>

        <div className="build-design__heading">
          <span className="build-design__heading-ref">{content.headline}</span>
          <span className="build-design__heading-own">{content.headline}</span>
        </div>

        <span className="build-design__lede">{content.lede}</span>

        <span className="build-design__button">{content.action}</span>

        <div className="build-design__palette build-design__palette--ref">
          {DESIGN_REFERENCE.palette.map((color) => (
            <span
              key={color.name}
              className="build-design__swatch"
              style={{ backgroundColor: color.hex }}
            />
          ))}
        </div>

        <div className="build-design__palette build-design__palette--own">
          {DESIGN_OWN.palette.map((color) => (
            <span
              key={color.name}
              className="build-design__swatch"
              style={{ backgroundColor: color.hex }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

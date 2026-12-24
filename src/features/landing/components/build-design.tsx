import { useRef } from "react";
import { useBuildIllustration } from "../hooks/use-build-illustration";
import { DESIGN_OWN, DESIGN_REFERENCE } from "./build-your-own-data";
import { timingStyle } from "./showcase-style";

/**
 * Measured DESIGN.md properties and discovered images are applied to a
 * reference interface, then adapted into a different palette, typeface,
 * component shape and image composition. The customization happens in the
 * visitor's own workflow; no editor controls are implied.
 */
export function BuildDesign() {
  const rootRef = useRef<HTMLDivElement>(null);
  const live = useBuildIllustration(rootRef);
  const { reference, own } = DESIGN_OWN;

  return (
    <div
      ref={rootRef}
      className="build-ill build-design"
      data-live={live ? "true" : "false"}
      aria-hidden="true"
    >
      <svg
        className="build-design__links"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          className="build-design__link"
          d="M 32 28 C 34 30, 36 31.5, 39.5 33"
          pathLength={1}
          style={timingStyle(1.35)}
        />
        <path
          className="build-design__link"
          d="M 32 72 C 34 70, 36 68.5, 39.5 67"
          pathLength={1}
          style={timingStyle(1.6)}
        />
      </svg>

      <aside className="build-design__refs">
        <section className="build-design__spec" style={timingStyle(0.15)}>
          <header className="build-design__panel-head">
            <span className="build-design__panel-file">{DESIGN_REFERENCE.file}</span>
            <span className="build-design__panel-meta">{DESIGN_REFERENCE.source}</span>
          </header>
          <dl className="build-design__spec-list">
            <div
              className="build-design__spec-row build-design__spec-row--type"
              style={timingStyle(0.85)}
            >
              <dt>Display</dt>
              <dd>{DESIGN_REFERENCE.display}</dd>
            </div>
            <div
              className="build-design__spec-row build-design__spec-row--palette"
              style={timingStyle(1.2)}
            >
              <dt>Palette</dt>
              <dd className="build-design__swatches">
                {DESIGN_REFERENCE.palette.map((color) => (
                  <span
                    key={color.name}
                    className="build-design__swatch"
                    style={{ backgroundColor: color.hex }}
                    title={`${color.name} ${color.hex}`}
                  />
                ))}
              </dd>
            </div>
            <div
              className="build-design__spec-row build-design__spec-row--shape"
              style={timingStyle(1.55)}
            >
              <dt>Shape</dt>
              <dd>Button {DESIGN_REFERENCE.radius}</dd>
            </div>
          </dl>
        </section>

        <section className="build-design__assets" style={timingStyle(0.35)}>
          <header className="build-design__panel-head">
            <span className="build-design__panel-file">Images</span>
            <span className="build-design__panel-meta">{DESIGN_REFERENCE.assets.length} files</span>
          </header>
          <ul className="build-design__asset-list">
            {DESIGN_REFERENCE.assets.map((asset, index) => (
              <li
                key={asset.filename}
                className={`build-design__asset build-design__asset--${index === 0 ? "ref" : "own"}`}
                style={timingStyle(1.35 + index * 0.15)}
              >
                <span className="build-design__asset-frame">
                  <img
                    src={asset.src}
                    width={asset.width}
                    height={asset.height}
                    alt=""
                    loading="lazy"
                    decoding="async"
                  />
                </span>
                <span className="build-design__asset-name">{asset.filename}</span>
                <span className="build-design__asset-facts">
                  {asset.width}×{asset.height}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </aside>

      <div className="build-design__mock" style={timingStyle(0.3)}>
        <header className="build-design__chrome">
          <span className="build-design__chrome-dots">
            <span />
            <span />
            <span />
          </span>
          <span className="build-design__url build-design__url--ref">
            {DESIGN_REFERENCE.source}
          </span>
          <span className="build-design__url build-design__url--own">{DESIGN_OWN.domain}</span>
        </header>
        <div className="build-design__page">
          <div className="build-design__media">
            <img
              className="build-design__photo build-design__photo--ref"
              src={reference.image.src}
              width={reference.image.width}
              height={reference.image.height}
              alt=""
              loading="lazy"
              decoding="async"
            />
            <img
              className="build-design__photo build-design__photo--own"
              src={own.image.src}
              width={own.image.width}
              height={own.image.height}
              alt=""
              loading="lazy"
              decoding="async"
            />
          </div>

          <div className="build-design__content">
            <span className="build-design__kicker">
              <span className="build-design__text--ref">{reference.kicker}</span>
              <span className="build-design__text--own">{own.kicker}</span>
            </span>
            <span className="build-design__headline">
              <span className="build-design__text--ref">{reference.headline}</span>
              <span className="build-design__text--own">{own.headline}</span>
            </span>
            <span className="build-design__lede">
              <span className="build-design__text--ref">{reference.lede}</span>
              <span className="build-design__text--own">{own.lede}</span>
            </span>
            <span className="build-design__button">
              <span className="build-design__button-label build-design__text--ref">
                {reference.action}
              </span>
              <span className="build-design__button-label build-design__text--own">
                {own.action}
              </span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

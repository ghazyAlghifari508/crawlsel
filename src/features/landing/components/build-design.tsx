import { useRef } from "react";
import { useBuildIllustration } from "../hooks/use-build-illustration";
import { DESIGN_OWN, DESIGN_REFERENCE } from "./build-your-own-data";

/**
 * A large vertical Tidewater preview is customized in stages while a compact
 * reference strip and image thumbnails show which extracted property is
 * being applied. The interface stays the dominant visual subject; no editor
 * controls or extraction metadata are implied.
 */
export function BuildDesign() {
  const rootRef = useRef<HTMLDivElement>(null);
  const live = useBuildIllustration(rootRef);
  const { content } = DESIGN_OWN;

  return (
    <div
      ref={rootRef}
      className="build-ill build-design"
      data-live={live ? "true" : "false"}
      aria-hidden="true"
    >
      <div className="build-design__preview">
        <header className="build-design__chrome">
          <span className="build-design__dots">
            <span />
            <span />
            <span />
          </span>
          <span className="build-design__urls">
            <span className="build-design__url build-design__url--ref">northlight.press</span>
            <span className="build-design__url build-design__url--own">{DESIGN_OWN.domain}</span>
          </span>
          <span className="build-design__chrome-label">
            <span className="build-design__chrome-label-ref">Reference</span>
            <span className="build-design__chrome-label-own">Your interface</span>
          </span>
        </header>
        <div className="build-design__page">
          <div className="build-design__media">
            <img
              className="build-design__photo build-design__photo--ref"
              src={content.image.src}
              width={content.image.width}
              height={content.image.height}
              alt=""
              loading="lazy"
              decoding="async"
            />
            <img
              className="build-design__photo build-design__photo--own"
              src={content.ownImage.src}
              width={content.ownImage.width}
              height={content.ownImage.height}
              alt=""
              loading="lazy"
              decoding="async"
            />
          </div>
          <div className="build-design__content">
            <span className="build-design__kicker">{content.kicker}</span>
            <span className="build-design__headline">
              <span className="build-design__headline-ref">{content.headline}</span>
              <span className="build-design__headline-own">{content.headline}</span>
            </span>
            <span className="build-design__lede">{content.lede}</span>
            <span className="build-design__button">{content.action}</span>
          </div>
        </div>
      </div>

      <aside className="build-design__references">
        <section className="build-design__strip">
          <span className="build-design__strip-title">Design reference</span>
          <dl className="build-design__properties">
            <div className="build-design__property build-design__property--type">
              <dt>Typography</dt>
              <dd>{DESIGN_REFERENCE.display}</dd>
            </div>
            <div className="build-design__property build-design__property--palette">
              <dt>Colors</dt>
              <dd className="build-design__swatches">
                {DESIGN_REFERENCE.palette.map((color) => (
                  <span
                    key={color.name}
                    className="build-design__swatch"
                    style={{ backgroundColor: color.hex }}
                  />
                ))}
              </dd>
            </div>
            <div className="build-design__property build-design__property--shape">
              <dt>Radius</dt>
              <dd>{DESIGN_REFERENCE.radius}</dd>
            </div>
          </dl>
        </section>

        <section className="build-design__images">
          <span className="build-design__strip-title">Images</span>
          <ul className="build-design__thumbs">
            {DESIGN_REFERENCE.images.map((image, index) => (
              <li
                key={image.filename}
                className={`build-design__thumb build-design__thumb--${
                  index === 0 ? "ref" : index === 1 ? "own" : "extra"
                }`}
              >
                <img
                  src={image.src}
                  width={image.width}
                  height={image.height}
                  alt=""
                  loading="lazy"
                  decoding="async"
                />
              </li>
            ))}
          </ul>
        </section>
      </aside>
    </div>
  );
}

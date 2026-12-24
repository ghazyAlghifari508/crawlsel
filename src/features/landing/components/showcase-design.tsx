import { DESIGN_SHOWCASE } from "./showcase-data";
import { boxStyle, timingStyle } from "./showcase-style";

/** Interface inspection and measured property extraction from the demo site. */
export function ShowcaseDesign() {
  const { screenshot, probes, typography, palette, spacing, button } = DESIGN_SHOWCASE;
  return (
    <div className="showcase-design">
      <figure className="showcase-design__source">
        <div className="showcase-design__frame">
          <img
            src={screenshot.src}
            width={screenshot.width}
            height={screenshot.height}
            alt={screenshot.alt}
            decoding="async"
          />
          <span
            className="showcase-design__probe showcase-design__probe--heading"
            style={boxStyle(probes.heading)}
            aria-hidden="true"
          />
          <span
            className="showcase-design__probe showcase-design__probe--surface"
            style={boxStyle(probes.surface)}
            aria-hidden="true"
          />
          <span
            className="showcase-design__probe showcase-design__probe--lede"
            style={boxStyle(probes.lede)}
            aria-hidden="true"
          />
          <span
            className="showcase-design__probe showcase-design__probe--accent"
            style={boxStyle(probes.accent)}
            aria-hidden="true"
          />
        </div>
        <figcaption className="showcase-demo__caption">
          Source · {DESIGN_SHOWCASE.sourceLabel}
        </figcaption>
      </figure>

      <section className="showcase-design__spec" aria-label="Extracted design specification">
        <div className="showcase-design__file">
          <span className="showcase-design__file-name">DESIGN.md</span>
          <span className="showcase-design__file-meta">measured tokens</span>
        </div>

        <section
          className="showcase-design__block showcase-design__block--typography"
          style={timingStyle(1)}
          aria-label="Typography"
        >
          <h3 className="showcase-design__block-title">Typography</h3>
          <dl className="showcase-design__rows">
            {typography.map((item) => (
              <div key={item.role} className="showcase-design__row">
                <dt>{item.role}</dt>
                <dd>
                  <span className="showcase-design__family">{item.family}</span>
                  <span>
                    {item.size} / {item.lineHeight} · {item.weight}
                    {item.tracking ? ` · ${item.tracking}` : ""}
                  </span>
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section
          className="showcase-design__block showcase-design__block--colors"
          style={timingStyle(3.2)}
          aria-label="Color palette"
        >
          <h3 className="showcase-design__block-title">Color palette</h3>
          <ul className="showcase-design__palette">
            {palette.map((color) => (
              <li key={color.name} className="showcase-design__swatch" title={color.role}>
                <span
                  className="showcase-design__swatch-chip"
                  style={{ backgroundColor: color.hex }}
                  aria-hidden="true"
                />
                <span className="showcase-design__swatch-name">{color.name}</span>
                <span className="showcase-design__swatch-hex">{color.hex}</span>
              </li>
            ))}
          </ul>
        </section>

        <section
          className="showcase-design__block showcase-design__block--shape"
          style={timingStyle(5)}
          aria-label="Shape and spacing"
        >
          <h3 className="showcase-design__block-title">Shape &amp; spacing</h3>
          <dl className="showcase-design__facts">
            {spacing.map((fact) => (
              <div key={fact.label}>
                <dt>{fact.label}</dt>
                <dd>{fact.value}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section
          className="showcase-design__block showcase-design__block--component"
          style={timingStyle(6.3)}
          aria-label="Button component"
        >
          <h3 className="showcase-design__block-title">Button component</h3>
          <div className="showcase-design__component">
            <span
              className="showcase-design__button-preview"
              style={{
                backgroundColor: button.fill,
                color: button.text,
                fontFamily: "var(--font-sans)",
                fontSize: button.size,
                lineHeight: button.lineHeight,
                fontWeight: button.weight,
                padding: button.padding,
                borderRadius: button.radius,
                border: button.border,
              }}
            >
              {button.label}
            </span>
            <dl className="showcase-design__facts showcase-design__facts--component">
              <div>
                <dt>Label</dt>
                <dd>
                  {button.font} {button.size} / {button.lineHeight} · {button.weight}
                </dd>
              </div>
              <div>
                <dt>Box</dt>
                <dd>
                  {button.padding} · {button.radius}
                </dd>
              </div>
            </dl>
          </div>
        </section>
      </section>
    </div>
  );
}

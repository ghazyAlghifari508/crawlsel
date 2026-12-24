import { buildHtmlSourceView, HTML_SOURCE_TOKEN_CLASS } from "~/features/scrape/utils/html-source";
import { HTML_SHOWCASE } from "./showcase-data";
import { boxStyle, type ShowcaseStyle } from "./showcase-style";

const HTML_VIEW = buildHtmlSourceView(HTML_SHOWCASE.excerpt);
const { image: IMAGE_LINES, title: TITLE_LINES, button: BUTTON_LINES } = HTML_SHOWCASE.lineRanges;
const { probes } = HTML_SHOWCASE;

const SELECTION_STYLE: ShowcaseStyle = {
  "--title-x": `${probes.title.x}%`,
  "--title-y": `${probes.title.y}%`,
  "--title-w": `${probes.title.w}%`,
  "--title-h": `${probes.title.h}%`,
  "--button-x": `${probes.button.x}%`,
  "--button-y": `${probes.button.y}%`,
  "--button-w": `${probes.button.w}%`,
  "--button-h": `${probes.button.h}%`,
  "--image-x": `${probes.image.x}%`,
  "--image-y": `${probes.image.y}%`,
  "--image-w": `${probes.image.w}%`,
  "--image-h": `${probes.image.h}%`,
};

/** Rendered interface and its real markup, linked by synchronized emphasis. */
export function ShowcaseHtml() {
  const { screenshot } = HTML_SHOWCASE;
  return (
    <div className="showcase-html">
      <figure className="showcase-html__source">
        <div className="showcase-html__frame">
          <img
            src={screenshot.src}
            width={screenshot.width}
            height={screenshot.height}
            alt={screenshot.alt}
            decoding="async"
          />
          <span
            className="showcase-html__outline showcase-html__outline--title"
            style={boxStyle(probes.title)}
            aria-hidden="true"
          />
          <span
            className="showcase-html__outline showcase-html__outline--button"
            style={boxStyle(probes.button)}
            aria-hidden="true"
          />
          <span
            className="showcase-html__outline showcase-html__outline--image"
            style={boxStyle(probes.image)}
            aria-hidden="true"
          />
          <div className="showcase-html__selection" style={SELECTION_STYLE} aria-hidden="true">
            <span className="showcase-html__selection-tag showcase-html__selection-tag--title">
              h2
            </span>
            <span className="showcase-html__selection-tag showcase-html__selection-tag--button">
              a.button
            </span>
            <span className="showcase-html__selection-tag showcase-html__selection-tag--image">
              img
            </span>
          </div>
        </div>
      </figure>

      <section className="showcase-html__code" aria-label="Rendered HTML excerpt">
        <div className="showcase-html__code-head">
          <span className="showcase-html__file">index.html</span>
          <span className="showcase-html__meta">{HTML_VIEW.rows.length} lines</span>
        </div>
        <div className="showcase-html__code-body">
          {HTML_VIEW.rows.map((row) => {
            const kind =
              row.lineNumber >= TITLE_LINES[0] && row.lineNumber <= TITLE_LINES[1]
                ? "title"
                : row.lineNumber >= BUTTON_LINES[0] && row.lineNumber <= BUTTON_LINES[1]
                  ? "button"
                  : row.lineNumber >= IMAGE_LINES[0] && row.lineNumber <= IMAGE_LINES[1]
                    ? "image"
                    : null;
            return (
              <div
                key={row.lineNumber}
                className={`showcase-html__line${kind ? ` showcase-html__line--${kind}` : ""}`}
              >
                <span className="showcase-html__number" aria-hidden="true">
                  {row.lineNumber}
                </span>
                <span className="showcase-html__text">
                  {row.tokens.length === 0
                    ? "\u00a0"
                    : row.tokens.map((token, index) => {
                        const className = HTML_SOURCE_TOKEN_CLASS[token.kind];
                        return (
                          <span
                            // biome-ignore lint/suspicious/noArrayIndexKey: token order is stable for this static excerpt.
                            key={index}
                            className={className ?? undefined}
                          >
                            {token.text}
                          </span>
                        );
                      })}
                </span>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

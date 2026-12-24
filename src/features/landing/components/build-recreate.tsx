import { useRef } from "react";
import {
  buildHtmlSourceView,
  HTML_SOURCE_TOKEN_CLASS,
  type HtmlSourceRow,
} from "~/features/scrape/utils/html-source";
import { useBuildIllustration } from "../hooks/use-build-illustration";
import {
  RECREATE_HTML_EXCERPT,
  RECREATE_HTML_LINES,
  RECREATE_JSX_LINES,
  RECREATE_JSX_SOURCE,
  RECREATE_OWN,
} from "./build-your-own-data";
import { HTML_SHOWCASE } from "./showcase-data";
import { type ShowcaseStyle, timingStyle } from "./showcase-style";

const HTML_VIEW = buildHtmlSourceView(RECREATE_HTML_EXCERPT);
const JSX_VIEW = buildHtmlSourceView(RECREATE_JSX_SOURCE);
const { screenshot } = HTML_SHOWCASE;

interface CodePanelProps {
  rows: HtmlSourceRow[];
  file: string;
  meta: string;
  emphasis: { media: number; title: number; action: number };
  delay: number;
  tone: "html" | "jsx";
}

function lineEmphasisClass(line: number, emphasis: CodePanelProps["emphasis"]): string {
  if (line === emphasis.media) return "build-code__line--media";
  if (line === emphasis.title) return "build-code__line--title";
  if (line === emphasis.action) return "build-code__line--action";
  return "";
}

function CodePanel({ rows, file, meta, emphasis, delay, tone }: CodePanelProps) {
  return (
    <section className={`build-code build-code--${tone}`} style={timingStyle(delay)}>
      <header className="build-code__head">
        <span className="build-code__file">{file}</span>
        <span className="build-code__meta">{meta}</span>
      </header>
      <div className="build-code__body">
        {rows.map((row, index) => {
          const emphasisClass = lineEmphasisClass(row.lineNumber, emphasis);
          return (
            <div
              key={row.lineNumber}
              className={`build-code__line${emphasisClass ? ` ${emphasisClass}` : ""}`}
              style={{ "--line": index } as ShowcaseStyle}
            >
              <span className="build-code__number" aria-hidden="true">
                {row.lineNumber}
              </span>
              <span className="build-code__text">
                {row.tokens.length === 0
                  ? "\u00a0"
                  : row.tokens.map((token, tokenIndex) => {
                      const className = HTML_SOURCE_TOKEN_CLASS[token.kind];
                      return (
                        <span
                          // biome-ignore lint/suspicious/noArrayIndexKey: token order is stable for this static excerpt.
                          key={tokenIndex}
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
  );
}

/**
 * Reference → rendered HTML → developer JSX → own rendered component.
 * The markup and photograph are real extraction assets; the JSX is an
 * explanatory implementation example, and the final card belongs to the
 * visitor's own project (no automatic conversion is implied).
 */
export function BuildRecreate() {
  const rootRef = useRef<HTMLDivElement>(null);
  const live = useBuildIllustration(rootRef);

  return (
    <div
      ref={rootRef}
      className="build-ill build-recreate"
      data-live={live ? "true" : "false"}
      aria-hidden="true"
    >
      <svg
        className="build-recreate__links"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          className="build-recreate__link"
          d="M 52 26 C 53 26, 54.5 26, 56.5 26"
          pathLength={1}
          style={timingStyle(1.05)}
        />
        <path
          className="build-recreate__link"
          d="M 58 49 C 54 53, 49 47, 45 52"
          pathLength={1}
          style={timingStyle(2.85)}
        />
        <path
          className="build-recreate__link"
          d="M 47 75 C 49 75, 54 75, 56.5 75"
          pathLength={1}
          style={timingStyle(4.35)}
        />
      </svg>

      <figure className="build-recreate__reference" style={timingStyle(0.3)}>
        <header className="build-recreate__reference-bar">
          <span className="build-recreate__reference-url">northlight.press</span>
          <span className="build-recreate__reference-meta">reference</span>
        </header>
        <div className="build-recreate__viewport">
          <img
            src={screenshot.src}
            width={screenshot.width}
            height={screenshot.height}
            alt=""
            loading="lazy"
            decoding="async"
          />
          <span className="build-recreate__bracket" />
          <span className="build-recreate__select-tag">article.feature</span>
        </div>
      </figure>

      <CodePanel
        rows={HTML_VIEW.rows}
        file="index.html"
        meta="extracted"
        emphasis={RECREATE_HTML_LINES}
        delay={1.2}
        tone="html"
      />

      <CodePanel
        rows={JSX_VIEW.rows}
        file="FeatureStory.tsx"
        meta="your code"
        emphasis={RECREATE_JSX_LINES}
        delay={2.95}
        tone="jsx"
      />

      <article className="build-recreate__own" style={timingStyle(4.55)}>
        <header className="build-recreate__own-bar">
          <span className="build-recreate__own-file">{RECREATE_OWN.file}</span>
          <span className="build-recreate__own-meta">{RECREATE_OWN.meta}</span>
        </header>
        <div className="build-recreate__own-card">
          <div className="build-recreate__own-media">
            <img
              className="build-recreate__own-photo build-recreate__own-photo--ref"
              src={RECREATE_OWN.referenceImage.src}
              width={RECREATE_OWN.referenceImage.width}
              height={RECREATE_OWN.referenceImage.height}
              alt=""
              loading="lazy"
              decoding="async"
            />
            <img
              className="build-recreate__own-photo build-recreate__own-photo--own"
              src={RECREATE_OWN.ownImage.src}
              width={RECREATE_OWN.ownImage.width}
              height={RECREATE_OWN.ownImage.height}
              alt=""
              loading="lazy"
              decoding="async"
            />
            <span className="build-recreate__own-tag">Field notes</span>
          </div>
          <div className="build-recreate__own-body">
            <p className="build-recreate__own-kicker">{RECREATE_OWN.kicker}</p>
            <h4 className="build-recreate__own-title">{RECREATE_OWN.title}</h4>
            <span className="build-recreate__own-cta">
              {RECREATE_OWN.action}
              <span aria-hidden="true">→</span>
            </span>
          </div>
        </div>
      </article>
    </div>
  );
}

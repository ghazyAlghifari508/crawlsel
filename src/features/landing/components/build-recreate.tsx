import { useLayoutEffect, useRef, useState } from "react";
import {
  buildHtmlSourceView,
  HTML_SOURCE_TOKEN_CLASS,
  type HtmlSourceRow,
} from "~/features/scrape/utils/html-source";
import { useBuildIllustration } from "../hooks/use-build-illustration";
import {
  RECREATE_HTML_EXCERPT,
  RECREATE_JSX_SOURCE,
  RECREATE_OWN,
  SHOWCASE_PHOTO,
} from "./build-your-own-data";
import type { ShowcaseStyle } from "./showcase-style";

const HTML_VIEW = buildHtmlSourceView(RECREATE_HTML_EXCERPT);
const JSX_VIEW = buildHtmlSourceView(RECREATE_JSX_SOURCE);

interface RecreateRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface RecreateRects {
  article: RecreateRect;
  image: RecreateRect;
  title: RecreateRect;
  action: RecreateRect;
}

const SELECTOR_STEPS = [
  { label: "article.feature", delay: 0.4, duration: 1 },
  { label: "img", delay: 1.45, duration: 1 },
  { label: "h2", delay: 2.5, duration: 1 },
  { label: "a.button", delay: 3.55, duration: 1 },
] as const;

function headingLine(rows: HtmlSourceRow[]): number {
  return (
    rows.find((row) => row.tokens.some((token) => token.text.includes("<h2")))?.lineNumber ?? 0
  );
}

function CodeLines({ rows, heading }: { rows: HtmlSourceRow[]; heading: number }) {
  return (
    <div className="build-recreate__code">
      {rows.map((row) => (
        <div
          key={row.lineNumber}
          className={`build-recreate__code-line${
            row.lineNumber === heading ? " build-recreate__code-line--heading" : ""
          }`}
        >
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
        </div>
      ))}
    </div>
  );
}

function measureRects(
  viewport: HTMLElement,
  article: HTMLElement,
  image: HTMLElement,
  title: HTMLElement,
  action: HTMLElement,
): RecreateRects {
  const base = viewport.getBoundingClientRect();
  const read = (element: HTMLElement): RecreateRect => {
    const rect = element.getBoundingClientRect();
    return {
      x: rect.left - base.left,
      y: rect.top - base.top,
      w: rect.width,
      h: rect.height,
    };
  };
  return {
    article: read(article),
    image: read(image),
    title: read(title),
    action: read(action),
  };
}

/**
 * Sequential reference → markup → implementation → own component.
 * The reference article is rebuilt from the real Northlight markup, photo
 * and measured styles so element highlights follow actual DOM bounds. The
 * JSX is an explanatory implementation example; the final card belongs to
 * the visitor's own project (no automatic conversion is implied).
 */
export function BuildRecreate() {
  const rootRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const articleRef = useRef<HTMLElement>(null);
  const imageRef = useRef<HTMLElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const actionRef = useRef<HTMLAnchorElement>(null);
  const live = useBuildIllustration(rootRef);
  const [rects, setRects] = useState<RecreateRects | null>(null);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const article = articleRef.current;
    const image = imageRef.current;
    const title = titleRef.current;
    const action = actionRef.current;
    if (!viewport || !article || !image || !title || !action) return;

    let cancelled = false;
    const measure = () => {
      if (cancelled) return;
      setRects(measureRects(viewport, article, image, title, action));
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    void document.fonts.ready.then(measure);

    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, []);

  const highlightStyle: ShowcaseStyle = rects
    ? {
        "--hl-article-x": `${rects.article.x}px`,
        "--hl-article-y": `${rects.article.y}px`,
        "--hl-article-w": `${rects.article.w}px`,
        "--hl-article-h": `${rects.article.h}px`,
        "--hl-image-x": `${rects.image.x}px`,
        "--hl-image-y": `${rects.image.y}px`,
        "--hl-image-w": `${rects.image.w}px`,
        "--hl-image-h": `${rects.image.h}px`,
        "--hl-title-x": `${rects.title.x}px`,
        "--hl-title-y": `${rects.title.y}px`,
        "--hl-title-w": `${rects.title.w}px`,
        "--hl-title-h": `${rects.title.h}px`,
        "--hl-action-x": `${rects.action.x}px`,
        "--hl-action-y": `${rects.action.y}px`,
        "--hl-action-w": `${rects.action.w}px`,
        "--hl-action-h": `${rects.action.h}px`,
      }
    : {};

  return (
    <div
      ref={rootRef}
      className="build-ill build-recreate"
      data-live={live ? "true" : "false"}
      aria-hidden="true"
    >
      <section className="build-recreate__stage build-recreate__stage--reference">
        <div className="build-recreate__frame">
          <header className="build-recreate__bar">
            <span className="build-recreate__dots">
              <span />
              <span />
              <span />
            </span>
            <span className="build-recreate__url">northlight.press</span>
            <span className="build-recreate__selector">
              {SELECTOR_STEPS.map((step) => (
                <span
                  key={step.label}
                  className="build-recreate__selector-item"
                  style={
                    {
                      "--selector-delay": `${step.delay}s`,
                      "--selector-duration": `${step.duration}s`,
                    } as ShowcaseStyle
                  }
                >
                  {step.label}
                </span>
              ))}
            </span>
          </header>
          <div className="build-recreate__viewport" ref={viewportRef}>
            <article className="build-recreate__article" ref={articleRef}>
              <figure className="build-recreate__media" ref={imageRef}>
                <img
                  src={SHOWCASE_PHOTO.quietArchitecture.src}
                  width={SHOWCASE_PHOTO.quietArchitecture.width}
                  height={SHOWCASE_PHOTO.quietArchitecture.height}
                  alt=""
                  loading="lazy"
                  decoding="async"
                />
              </figure>
              <div className="build-recreate__body">
                <p className="build-recreate__kicker">Story · Issue 04</p>
                <h2 className="build-recreate__title" ref={titleRef}>
                  Quiet architecture in the high country
                </h2>
                <p className="build-recreate__excerpt">
                  On white walls, long shadows, and the rooms that ask you to lower your voice.
                </p>
                <a
                  className="build-recreate__cta"
                  href="/stories/quiet-architecture"
                  ref={actionRef}
                  tabIndex={-1}
                >
                  Read the story <span aria-hidden="true">→</span>
                </a>
              </div>
            </article>
            {rects ? <span className="build-recreate__highlight" style={highlightStyle} /> : null}
          </div>
        </div>
      </section>

      <section className="build-recreate__stage build-recreate__stage--code">
        <div className="build-recreate__frame">
          <header className="build-recreate__bar">
            <span className="build-recreate__dots">
              <span />
              <span />
              <span />
            </span>
            <span className="build-recreate__code-files">
              <span className="build-recreate__code-file build-recreate__code-file--html">
                index.html
              </span>
              <span className="build-recreate__code-file build-recreate__code-file--jsx">
                StoryCard.tsx
              </span>
            </span>
          </header>
          <div className="build-recreate__code-body">
            <div className="build-recreate__code-layer build-recreate__code-layer--html">
              <CodeLines rows={HTML_VIEW.rows} heading={headingLine(HTML_VIEW.rows)} />
            </div>
            <div className="build-recreate__code-layer build-recreate__code-layer--jsx">
              <CodeLines rows={JSX_VIEW.rows} heading={headingLine(JSX_VIEW.rows)} />
            </div>
          </div>
        </div>
      </section>

      <section className="build-recreate__stage build-recreate__stage--own">
        <div className="build-recreate__frame">
          <header className="build-recreate__bar">
            <span className="build-recreate__dots">
              <span />
              <span />
              <span />
            </span>
            <span className="build-recreate__code-file">{RECREATE_OWN.file}</span>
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
            </div>
            <div className="build-recreate__own-body">
              <p className="build-recreate__own-kicker">{RECREATE_OWN.kicker}</p>
              <h3 className="build-recreate__own-title">{RECREATE_OWN.title}</h3>
              <p className="build-recreate__own-excerpt">{RECREATE_OWN.excerpt}</p>
              <span className="build-recreate__own-cta">
                {RECREATE_OWN.action}
                <span aria-hidden="true">→</span>
              </span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

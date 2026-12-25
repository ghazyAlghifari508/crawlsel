import type { ReactNode } from "react";
import { buildHtmlSourceView } from "~/features/scrape/utils/html-source";
import type { ShowcaseStyle } from "./showcase-style";
import { boxStyle } from "./showcase-style";
import { WorkflowCode } from "./workflow-code";
import {
  boxCenter,
  cropBoxTop,
  WORKFLOW_DESIGN_INSPECTIONS,
  WORKFLOW_HTML_PROBE,
  WORKFLOW_MANUAL_HTML,
  WORKFLOW_MANUAL_IMAGES,
  WORKFLOW_MANUAL_ROUTES,
  WORKFLOW_SCREENSHOTS,
  WORKFLOW_SITE_LINKS,
  type WorkflowImageSave,
  type WorkflowInspection,
  type WorkflowScenarioId,
} from "./workflow-data";

interface Screenshot {
  src: string;
  width: number;
  height: number;
  alt: string;
}

const HTML_VIEW = buildHtmlSourceView(WORKFLOW_MANUAL_HTML.excerpt);
const ROUTE_DELAYS = [0, 1.02, 2.43, 3.84] as const;

/** The manual side of the comparison, one recognizable workflow per scenario. */
export function ManualWorkflow({ scenario }: { scenario: WorkflowScenarioId }) {
  switch (scenario) {
    case "design":
      return <ManualDesign />;
    case "html":
      return <ManualHtml />;
    case "images":
      return <ManualImages />;
    case "crawl":
      return <ManualCrawl />;
  }
}

function WorkflowPreview({
  screenshot,
  children,
}: {
  screenshot: Screenshot;
  children: ReactNode;
}) {
  return (
    <div className="workflow-preview">
      <img
        className="workflow-preview__image"
        src={screenshot.src}
        width={screenshot.width}
        height={screenshot.height}
        alt=""
        loading="lazy"
        decoding="async"
      />
      {children}
    </div>
  );
}

function WorkflowCursor({
  variant,
  style,
}: {
  variant: WorkflowScenarioId;
  style?: ShowcaseStyle;
}) {
  return (
    <span
      className={`workflow-cursor workflow-cursor--${variant}`}
      style={style}
      aria-hidden="true"
    >
      <svg
        className="workflow-cursor__arrow"
        width="18"
        height="22"
        viewBox="0 0 18 22"
        aria-hidden="true"
        focusable="false"
      >
        <path
          d="M1 1L1 17L5.4 13.1L8.2 20.2L11.2 18.8L8.4 11.9L14.2 11.4L1 1Z"
          fill="currentColor"
          stroke="#0d0d0d"
          strokeWidth="1.3"
          strokeLinejoin="round"
        />
      </svg>
      <span className="workflow-cursor__ripple workflow-cursor__ripple--one" />
      <span className="workflow-cursor__ripple workflow-cursor__ripple--two" />
      <span className="workflow-cursor__ripple workflow-cursor__ripple--three" />
    </span>
  );
}

function InspectionDetail({
  inspection,
  variant,
}: {
  inspection: WorkflowInspection;
  variant: "heading" | "cta";
}) {
  return (
    <div className={`workflow-inspector__detail workflow-inspector__detail--${variant}`}>
      <span className="workflow-inspector__selector">{inspection.selector}</span>
      <dl className="workflow-props">
        {inspection.properties.map((property) => (
          <div key={property.label} className="workflow-props__item">
            <dt>{property.label}</dt>
            <dd>{property.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function ManualDesign() {
  const [heading, cta] = WORKFLOW_DESIGN_INSPECTIONS;
  const headingBox = cropBoxTop(heading.box);
  const ctaBox = cropBoxTop(cta.box);
  const headingCenter = boxCenter(headingBox);
  const ctaCenter = boxCenter(ctaBox);
  const cursorStyle: ShowcaseStyle = {
    "--heading-x": `${headingCenter.x}%`,
    "--heading-y": `${headingCenter.y}%`,
    "--cta-x": `${ctaCenter.x}%`,
    "--cta-y": `${ctaCenter.y}%`,
  };

  return (
    <div className="workflow-manual workflow-manual--design">
      <WorkflowPreview screenshot={WORKFLOW_SCREENSHOTS.hero}>
        <span
          className="workflow-outline workflow-outline--heading"
          style={boxStyle(headingBox)}
          aria-hidden="true"
        />
        <span
          className="workflow-outline workflow-outline--cta"
          style={boxStyle(ctaBox)}
          aria-hidden="true"
        />
        <WorkflowCursor variant="design" style={cursorStyle} />
      </WorkflowPreview>

      <div className="workflow-inspector">
        <header className="workflow-inspector__head">
          <span>Inspector</span>
          <span className="workflow-inspector__count">
            <span className="workflow-inspector__count-one">1 element recorded</span>
            <span className="workflow-inspector__count-two">2 elements recorded</span>
          </span>
        </header>
        <div className="workflow-inspector__detail-wrap">
          <InspectionDetail inspection={heading} variant="heading" />
          <InspectionDetail inspection={cta} variant="cta" />
        </div>
        <ul className="workflow-recorded">
          <li className="workflow-recorded__item workflow-recorded__item--one">
            <code>{heading.selector}</code>
            <span>{heading.name}</span>
          </li>
          <li className="workflow-recorded__item workflow-recorded__item--two">
            <code>{cta.selector}</code>
            <span>{cta.name}</span>
          </li>
        </ul>
      </div>
    </div>
  );
}

function ManualHtml() {
  const titleCenter = boxCenter(WORKFLOW_HTML_PROBE);
  const cursorStyle: ShowcaseStyle = {
    "--title-x": `${titleCenter.x}%`,
    "--title-y": `${titleCenter.y}%`,
  };

  return (
    <div className="workflow-manual workflow-manual--html">
      <WorkflowPreview screenshot={WORKFLOW_SCREENSHOTS.feature}>
        <span
          className="workflow-outline workflow-outline--title"
          style={boxStyle(WORKFLOW_HTML_PROBE)}
          aria-hidden="true"
        />
        <WorkflowCursor variant="html" style={cursorStyle} />
      </WorkflowPreview>

      <section className="workflow-code workflow-code--manual">
        <header className="workflow-code__head">
          <span className="workflow-code__title">Inspected element</span>
          <span className="workflow-copy">
            <span className="workflow-copy__idle">Copy</span>
            <span className="workflow-copy__done">Copied</span>
          </span>
        </header>
        <WorkflowCode rows={HTML_VIEW.rows} highlight={WORKFLOW_MANUAL_HTML.highlightLines} />
      </section>
    </div>
  );
}

function DownloadItem({ save, index }: { save: WorkflowImageSave; index: number }) {
  return (
    <li className={`workflow-downloads__item workflow-downloads__item--${index + 1}`}>
      <img
        src={save.image.src}
        width={save.image.width}
        height={save.image.height}
        alt=""
        loading="lazy"
        decoding="async"
      />
    </li>
  );
}

function ManualImages() {
  const [first, second] = WORKFLOW_MANUAL_IMAGES;
  const firstCenter = boxCenter(first.box);
  const secondCenter = boxCenter(second.box);
  const cursorStyle: ShowcaseStyle = {
    "--first-x": `${firstCenter.x}%`,
    "--first-y": `${firstCenter.y}%`,
    "--second-x": `${secondCenter.x}%`,
    "--second-y": `${secondCenter.y}%`,
  };

  return (
    <div className="workflow-manual workflow-manual--images">
      <WorkflowPreview screenshot={WORKFLOW_SCREENSHOTS.gallery}>
        <span
          className="workflow-image-target workflow-image-target--one"
          style={boxStyle(first.box)}
          aria-hidden="true"
        />
        <span
          className="workflow-image-target workflow-image-target--two"
          style={boxStyle(second.box)}
          aria-hidden="true"
        />
        <span
          className="workflow-context-menu workflow-context-menu--one"
          style={{ left: `${first.menu.x}%`, top: `${first.menu.y}%` }}
          aria-hidden="true"
        >
          Save image as…
        </span>
        <span
          className="workflow-context-menu workflow-context-menu--two"
          style={{ left: `${second.menu.x}%`, top: `${second.menu.y}%` }}
          aria-hidden="true"
        >
          Save image as…
        </span>
        <WorkflowCursor variant="images" style={cursorStyle} />
      </WorkflowPreview>

      <div className="workflow-downloads">
        <span className="workflow-downloads__label">Downloads</span>
        <ul className="workflow-downloads__list">
          {WORKFLOW_MANUAL_IMAGES.map((save, index) => (
            <DownloadItem key={save.image.filename} save={save} index={index} />
          ))}
        </ul>
      </div>
    </div>
  );
}

function routeStyle(index: number): ShowcaseStyle {
  return { "--route-delay": `${ROUTE_DELAYS[index]}s` };
}

function ManualCrawl() {
  return (
    <div className="workflow-manual workflow-manual--crawl">
      <div className="workflow-site-nav">
        <span className="workflow-site-nav__wordmark">Northlight</span>
        <span className="workflow-site-nav__links">
          {WORKFLOW_SITE_LINKS.map((link) => (
            <span
              key={link.id}
              className={`workflow-site-nav__link workflow-site-nav__link--${link.id}`}
            >
              {link.label}
            </span>
          ))}
        </span>
        <WorkflowCursor variant="crawl" />
      </div>

      <div className="workflow-routes">
        <span className="workflow-routes__label">Visited pages</span>
        <ul className="workflow-routes__list">
          {WORKFLOW_MANUAL_ROUTES.map((route, index) => (
            <li key={route.path} className="workflow-route" style={routeStyle(index)}>
              <code>{route.path}</code>
              <span>{route.name}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

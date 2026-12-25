import { buildHtmlSourceView } from "~/features/scrape/utils/html-source";
import { timingStyle } from "./showcase-style";
import { WorkflowCode } from "./workflow-code";
import { WorkflowComposer } from "./workflow-composer";
import {
  WORKFLOW_CRAWL_HTML,
  WORKFLOW_CRAWL_TREE,
  WORKFLOW_CRAWLSEL_IMAGES,
  WORKFLOW_DESIGN_RESULT,
  WORKFLOW_REFERENCE,
  type WorkflowScenarioId,
  type WorkflowTreeRow,
} from "./workflow-data";

const HTML_VIEW = buildHtmlSourceView(WORKFLOW_CRAWL_HTML.excerpt);
const ROOTS = WORKFLOW_CRAWL_TREE.filter((row) => row.parentPath === null);

/** The Crawlsel side: one static composer and the matching extraction result. */
export function CrawlselWorkflow({ scenario }: { scenario: WorkflowScenarioId }) {
  return (
    <div className="workflow-crawlsel" data-scenario={scenario}>
      <WorkflowComposer mode={scenario} />
      {scenario === "design" ? <DesignResult /> : null}
      {scenario === "html" ? <HtmlResult /> : null}
      {scenario === "images" ? <ImagesResult /> : null}
      {scenario === "crawl" ? <CrawlResult /> : null}
    </div>
  );
}

function DesignResult() {
  const display =
    WORKFLOW_DESIGN_RESULT.typography.find((item) => item.role === "Display") ??
    WORKFLOW_DESIGN_RESULT.typography[0];
  const body =
    WORKFLOW_DESIGN_RESULT.typography.find((item) => item.role === "Body") ??
    WORKFLOW_DESIGN_RESULT.typography[1];
  const { button } = WORKFLOW_DESIGN_RESULT;

  return (
    <section className="workflow-result workflow-result--design">
      <header className="workflow-result__head">
        <span className="workflow-result__file">DESIGN.md</span>
      </header>

      <div className="workflow-result__section" style={timingStyle(3.2)}>
        <h3 className="workflow-result__section-title">Typography</h3>
        <dl className="workflow-type">
          <div className="workflow-type__row">
            <dt>Display</dt>
            <dd>
              <strong>{display.family}</strong>
              <span>
                {display.size} / {display.lineHeight} · {display.weight}
              </span>
            </dd>
          </div>
          <div className="workflow-type__row">
            <dt>Body</dt>
            <dd>
              <strong>{body.family}</strong>
              <span>
                {body.size} / {body.lineHeight} · {body.weight}
              </span>
            </dd>
          </div>
        </dl>
      </div>

      <div className="workflow-result__section" style={timingStyle(3.5)}>
        <h3 className="workflow-result__section-title">Palette</h3>
        <ul className="workflow-palette">
          {WORKFLOW_DESIGN_RESULT.palette.map((color) => (
            <li key={color.name} className="workflow-palette__item">
              <span
                className="workflow-palette__chip"
                style={{ backgroundColor: color.hex }}
                aria-hidden="true"
              />
              <span className="workflow-palette__name">{color.name}</span>
              <code className="workflow-palette__hex">{color.hex}</code>
            </li>
          ))}
        </ul>
      </div>

      <div className="workflow-result__section" style={timingStyle(3.8)}>
        <h3 className="workflow-result__section-title">Button</h3>
        <p className="workflow-button-spec">
          <strong>{button.font}</strong> {button.size} / {button.lineHeight} · {button.weight}
        </p>
        <p className="workflow-button-spec">
          Fill {button.fill} · Text {button.text} · Radius {button.radius}
        </p>
      </div>
    </section>
  );
}

function HtmlResult() {
  return (
    <section className="workflow-result workflow-result--html">
      <header className="workflow-result__head">
        <span className="workflow-result__file">Rendered HTML</span>
      </header>
      <WorkflowCode rows={HTML_VIEW.rows} highlight={WORKFLOW_CRAWL_HTML.highlightLines} />
    </section>
  );
}

function ImagesResult() {
  return (
    <section className="workflow-result workflow-result--images">
      <ul className="workflow-gallery">
        {WORKFLOW_CRAWLSEL_IMAGES.map((photo, index) => (
          <li
            key={photo.filename}
            className={`workflow-gallery__item${
              index === 0 ? " workflow-gallery__item--selected" : ""
            }`}
            style={timingStyle(3.2 + index * 0.15)}
          >
            <img
              src={photo.src}
              width={photo.width}
              height={photo.height}
              alt=""
              loading="lazy"
              decoding="async"
            />
            {index === 0 ? <span className="workflow-gallery__download">Download</span> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

function TreeBranch({ row }: { row: WorkflowTreeRow }) {
  const children = WORKFLOW_CRAWL_TREE.filter((entry) => entry.parentPath === row.path);
  return (
    <li className="workflow-tree__item">
      <div className="workflow-tree__row" style={timingStyle(row.delay)}>
        <code>{row.path}</code>
        <span>{row.name}</span>
      </div>
      {children.length > 0 ? (
        <ul className="workflow-tree__children">
          {children.map((child) => (
            <TreeBranch key={child.path} row={child} />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function CrawlResult() {
  return (
    <section className="workflow-result workflow-result--crawl">
      <header className="workflow-result__head">
        <span className="workflow-result__file">{WORKFLOW_REFERENCE.domain}</span>
        <span className="workflow-result__meta">depth 2</span>
      </header>
      <ul className="workflow-tree">
        {ROOTS.map((root) => (
          <TreeBranch key={root.path} row={root} />
        ))}
      </ul>
    </section>
  );
}

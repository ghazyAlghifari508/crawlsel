import { useEffect, useRef, useState } from "react";
import { BrandLogo } from "~/components/brand/brand-logo";
import { useLive } from "~/components/ui/knowns/illustrations/use-in-view";
import { PageContainer } from "~/components/ui/page-container";
import { CrawlselWorkflow } from "./workflow-crawlsel";
import {
  WORKFLOW_SCENARIO_MS,
  WORKFLOW_SCENARIO_ORDER,
  type WorkflowScenarioId,
} from "./workflow-data";
import { ManualWorkflow } from "./workflow-manual";

const LAST_INDEX = WORKFLOW_SCENARIO_ORDER.length - 1;

/**
 * UI-10: the same Northlight reference collected manually and extracted with
 * Crawlsel. One timer advances four synchronized scenarios; every visual beat
 * is CSS, paused outside the viewport and removed under reduced motion.
 */
export function WorkflowComparison() {
  const sectionRef = useRef<HTMLElement>(null);
  const { live, reduced } = useLive(sectionRef);
  const [index, setIndex] = useState(0);
  const remainingRef = useRef(WORKFLOW_SCENARIO_MS);
  const startedAtRef = useRef<number | null>(null);

  useEffect(() => {
    if (!reduced) return;
    remainingRef.current = WORKFLOW_SCENARIO_MS;
    setIndex(0);
  }, [reduced]);

  useEffect(() => {
    if (reduced || !live || index >= LAST_INDEX) return;
    const startedAt = performance.now();
    startedAtRef.current = startedAt;
    const timer = window.setTimeout(() => {
      startedAtRef.current = null;
      remainingRef.current = WORKFLOW_SCENARIO_MS;
      setIndex((current) => Math.min(current + 1, LAST_INDEX));
    }, remainingRef.current);

    return () => {
      window.clearTimeout(timer);
      if (startedAtRef.current !== null) {
        const elapsed = performance.now() - startedAtRef.current;
        remainingRef.current = Math.max(0, remainingRef.current - elapsed);
        startedAtRef.current = null;
      }
    };
  }, [index, live, reduced]);

  const scenario: WorkflowScenarioId = reduced
    ? WORKFLOW_SCENARIO_ORDER[0]
    : (WORKFLOW_SCENARIO_ORDER[index] ?? WORKFLOW_SCENARIO_ORDER[0]);

  return (
    <section ref={sectionRef} className="workflow-compare" aria-labelledby="workflow-compare-title">
      <PageContainer>
        <header className="workflow-compare__head">
          <h2 id="workflow-compare-title" className="workflow-compare__title">
            Spend less time collecting references.
          </h2>
          <p className="workflow-compare__lead">
            Skip the repetitive work of inspecting pages, collecting assets, and mapping website
            structure. Spend more time designing and building.
          </p>
        </header>

        <div
          className="workflow-compare__frame"
          data-live={live && !reduced ? "true" : "false"}
          data-reduced={reduced ? "true" : "false"}
        >
          <div className="workflow-compare__side">
            <header className="workflow-compare__side-head">
              <span className="workflow-compare__side-label">Manually</span>
            </header>
            <div className="workflow-compare__stage" aria-hidden="true">
              <ManualWorkflow key={scenario} scenario={scenario} />
            </div>
          </div>

          <div className="workflow-compare__divider" aria-hidden="true" />

          <div className="workflow-compare__side">
            <header className="workflow-compare__side-head">
              <span className="workflow-compare__side-label workflow-compare__side-label--brand">
                <BrandLogo size={14} label="" />
                With Crawlsel
              </span>
            </header>
            <div className="workflow-compare__stage" aria-hidden="true">
              <CrawlselWorkflow key={scenario} scenario={scenario} />
            </div>
          </div>
        </div>

        <p className="visually-hidden">
          A four-part comparison on the Northlight reference website. Manually, a designer inspects
          each heading and button, copies element markup, saves images one by one, and visits pages
          individually. With Crawlsel, the same website is extracted in four modes: DESIGN.md, HTML,
          Images, and Crawl Website.
        </p>
      </PageContainer>
    </section>
  );
}

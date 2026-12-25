import { useRef, useState } from "react";
import { BrandLogo } from "~/components/brand/brand-logo";
import { useLive } from "~/components/ui/knowns/illustrations/use-in-view";
import { PageContainer } from "~/components/ui/page-container";
import { CrawlselWorkflow } from "./workflow-crawlsel";
import { WORKFLOW_SCENARIO_ORDER, type WorkflowScenarioId } from "./workflow-data";
import { ManualWorkflow } from "./workflow-manual";
import { WorkflowModeTabs } from "./workflow-mode-tabs";

const DEFAULT_SCENARIO: WorkflowScenarioId = WORKFLOW_SCENARIO_ORDER[0];

/**
 * UI-13: the same Northlight reference collected manually and extracted with
 * Crawlsel. One shared tab set above the comparison controls both sides; every
 * visual beat is CSS, paused outside the viewport and removed under reduced
 * motion. Selecting a mode remounts both stages so each sequence starts from
 * its own first frame.
 */
export function WorkflowComparison() {
  const sectionRef = useRef<HTMLElement>(null);
  const { live, reduced } = useLive(sectionRef);
  const [scenario, setScenario] = useState<WorkflowScenarioId>(DEFAULT_SCENARIO);

  return (
    <section ref={sectionRef} className="workflow-compare" aria-labelledby="workflow-compare-title">
      <PageContainer width="wide">
        <header className="workflow-compare__head">
          <h2 id="workflow-compare-title" className="workflow-compare__title">
            Spend less time collecting references.
          </h2>
          <p className="workflow-compare__lead">
            Skip the repetitive work of inspecting pages, collecting assets, and mapping website
            structure. Spend more time designing and building.
          </p>
        </header>

        <WorkflowModeTabs mode={scenario} onSelect={setScenario} />

        <div
          id="workflow-comparison"
          role="tabpanel"
          aria-labelledby={`workflow-tab-${scenario}`}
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
          A four-part comparison on the Northlight reference website, controlled by the scenario
          tabs above it. Manually, a designer inspects each heading and button, copies element
          markup, saves images one by one, and visits pages individually. With Crawlsel, the same
          website is extracted in four modes: HTML, DESIGN.md, Images, and Crawl Website.
        </p>
      </PageContainer>
    </section>
  );
}

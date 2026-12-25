import { CodeIcon, ImagesIcon, SwatchesIcon, TreeStructureIcon } from "@phosphor-icons/react";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import {
  useInView,
  usePageVisible,
  useReducedMotion,
} from "~/components/ui/knowns/illustrations/use-in-view";
import { PageContainer } from "~/components/ui/page-container";
import { nextTabTarget } from "~/components/ui/tab-navigation";
import { ShowcaseCrawl } from "./showcase-crawl";
import { SHOWCASE_FEATURES, type ShowcaseFeatureId } from "./showcase-data";
import { ShowcaseDesign } from "./showcase-design";
import { ShowcaseHtml } from "./showcase-html";
import { ShowcaseImages } from "./showcase-images";

const CYCLE_MS = 11_000;

const FEATURE_ICONS = {
  crawl: TreeStructureIcon,
  design: SwatchesIcon,
  html: CodeIcon,
  images: ImagesIcon,
} as const;

const FEATURE_IDS = SHOWCASE_FEATURES.map((feature) => feature.id);

/**
 * Landing feature showcase. A finite autoplay sequence advances through the
 * four capabilities while the section is visible and the document is shown;
 * any manual selection stops autoplay and plays that feature once.
 */
export function FeatureShowcase() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const inView = useInView(sectionRef, "120px");
  const pageVisible = usePageVisible();
  const reduced = useReducedMotion();
  const [hydrated, setHydrated] = useState(false);
  const live = hydrated && inView && pageVisible && !reduced;

  useEffect(() => {
    setHydrated(true);
  }, []);

  const [activeIndex, setActiveIndex] = useState(0);
  const [runId, setRunId] = useState(0);
  const [manual, setManual] = useState(false);
  const remainingRef = useRef(CYCLE_MS);
  const startedAtRef = useRef<number | null>(null);
  const tabRefs = useRef(new Map<ShowcaseFeatureId, HTMLButtonElement>());

  const active = SHOWCASE_FEATURES[activeIndex] ?? SHOWCASE_FEATURES[0];

  useEffect(() => {
    if (reduced) {
      startedAtRef.current = null;
      remainingRef.current = CYCLE_MS;
      return;
    }
    if (!live || manual) return;
    if (activeIndex >= SHOWCASE_FEATURES.length - 1) return;
    const startedAt = performance.now();
    startedAtRef.current = startedAt;
    const timer = window.setTimeout(() => {
      startedAtRef.current = null;
      remainingRef.current = CYCLE_MS;
      setActiveIndex(Math.min(activeIndex + 1, SHOWCASE_FEATURES.length - 1));
      setRunId((id) => id + 1);
    }, remainingRef.current);

    return () => {
      window.clearTimeout(timer);
      if (startedAtRef.current !== null) {
        const elapsed = performance.now() - startedAtRef.current;
        remainingRef.current = Math.max(0, remainingRef.current - elapsed);
        startedAtRef.current = null;
      }
    };
  }, [activeIndex, live, manual, reduced]);

  function selectFeature(index: number) {
    const next = SHOWCASE_FEATURES[index];
    if (!next) return;
    startedAtRef.current = null;
    remainingRef.current = CYCLE_MS;
    setManual(true);
    setActiveIndex(index);
    setRunId((id) => id + 1);
  }

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, current: ShowcaseFeatureId) {
    const next = nextTabTarget(event.key, FEATURE_IDS, current);
    if (!next) return;
    event.preventDefault();
    const index = SHOWCASE_FEATURES.findIndex((feature) => feature.id === next);
    if (index < 0) return;
    selectFeature(index);
    tabRefs.current.get(next)?.focus();
  }

  return (
    <section
      ref={sectionRef}
      id="features"
      className="feature-showcase"
      aria-labelledby="feature-showcase-title"
    >
      <PageContainer width="wide">
        <header className="feature-showcase__head">
          <h2 id="feature-showcase-title" className="feature-showcase__title">
            Every website, <span className="feature-showcase__accent">in more detail.</span>
          </h2>
          <p className="feature-showcase__lead">
            Discover linked pages, extract design specifications, inspect rendered HTML, and collect
            images from websites.
          </p>
        </header>

        <div className="feature-showcase__frame" data-live={live ? "true" : "false"}>
          <div
            className="feature-showcase__nav"
            role="tablist"
            aria-label="Extraction capabilities"
            aria-orientation="vertical"
            onFocus={() => {
              if (!manual) {
                startedAtRef.current = null;
                setManual(true);
              }
            }}
          >
            {SHOWCASE_FEATURES.map((feature, index) => {
              const Icon = FEATURE_ICONS[feature.id];
              const selected = index === activeIndex;
              return (
                <button
                  key={feature.id}
                  ref={(element) => {
                    if (element) tabRefs.current.set(feature.id, element);
                    else tabRefs.current.delete(feature.id);
                  }}
                  id={`showcase-tab-${feature.id}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={`showcase-panel-${feature.id}`}
                  tabIndex={selected ? 0 : -1}
                  className="feature-showcase__tab"
                  onClick={() => selectFeature(index)}
                  onKeyDown={(event) => onTabKeyDown(event, feature.id)}
                >
                  <span className="feature-showcase__tab-icon" aria-hidden="true">
                    <Icon size={20} weight="regular" />
                  </span>
                  <span className="feature-showcase__tab-copy">
                    <span className="feature-showcase__tab-title">{feature.title}</span>
                    <span className="feature-showcase__tab-desc">{feature.description}</span>
                  </span>
                  {selected ? (
                    <span key={runId} className="feature-showcase__progress" aria-hidden="true" />
                  ) : null}
                </button>
              );
            })}
          </div>

          <div className="feature-showcase__stage">
            <div
              key={`${active.id}-${runId}`}
              id={`showcase-panel-${active.id}`}
              role="tabpanel"
              aria-labelledby={`showcase-tab-${active.id}`}
              className="feature-showcase__panel"
            >
              {active.id === "crawl" ? <ShowcaseCrawl /> : null}
              {active.id === "design" ? <ShowcaseDesign /> : null}
              {active.id === "html" ? <ShowcaseHtml /> : null}
              {active.id === "images" ? <ShowcaseImages reduced={reduced} /> : null}
            </div>
          </div>
        </div>
      </PageContainer>
    </section>
  );
}

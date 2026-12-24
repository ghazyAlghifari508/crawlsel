import { useRef } from "react";
import { useBuildIllustration } from "../hooks/use-build-illustration";
import {
  PLANNED_SITE,
  type PlannedPage,
  SHOWCASE_PHOTO,
  STRUCTURE_LINKS,
  STRUCTURE_SOURCE_ROWS,
} from "./build-your-own-data";
import { timingStyle } from "./showcase-style";

/** Vertical centers of the five rows in the top mapping panels, in % of the 400px stage. */
const ROW_Y = [12, 16, 20, 24, 28] as const;

function linkPath(from: number, to: number): string {
  const y1 = ROW_Y[from] ?? 12;
  const y2 = ROW_Y[to] ?? 12;
  return `M 34.5 ${y1} C 36 ${y1}, 37 ${y2}, 38.5 ${y2}`;
}

function MiniPhoto({
  src,
  width,
  height,
  className,
}: {
  src: string;
  width: number;
  height: number;
  className?: string;
}) {
  return (
    <img
      className={className ? `build-mini__photo ${className}` : "build-mini__photo"}
      src={src}
      width={width}
      height={height}
      alt=""
      loading="lazy"
      decoding="async"
    />
  );
}

function PageMock({ page }: { page: PlannedPage }) {
  const { stillWater, quietArchitecture, desertForms, northAtlantic, cabinLake, highlands } =
    SHOWCASE_PHOTO;

  if (page.id === "home") {
    return (
      <div className="build-mini build-mini--home">
        <span className="build-mini__bar" />
        <MiniPhoto
          src={stillWater.src}
          width={stillWater.width}
          height={stillWater.height}
          className="build-mini__photo--hero"
        />
        <span className="build-mini__line build-mini__line--title" />
        <span className="build-mini__line build-mini__line--short" />
        <span className="build-mini__pill" />
      </div>
    );
  }

  if (page.id === "work") {
    return (
      <div className="build-mini build-mini--work">
        <span className="build-mini__bar" />
        <span className="build-mini__grid">
          <MiniPhoto
            src={quietArchitecture.src}
            width={quietArchitecture.width}
            height={quietArchitecture.height}
          />
          <MiniPhoto src={desertForms.src} width={desertForms.width} height={desertForms.height} />
          <MiniPhoto
            src={northAtlantic.src}
            width={northAtlantic.width}
            height={northAtlantic.height}
          />
          <MiniPhoto src={cabinLake.src} width={cabinLake.width} height={cabinLake.height} />
        </span>
        <span className="build-mini__line build-mini__line--short" />
      </div>
    );
  }

  if (page.id === "journal") {
    return (
      <div className="build-mini build-mini--journal">
        <span className="build-mini__line build-mini__line--kicker" />
        <span className="build-mini__line build-mini__line--title" />
        <MiniPhoto src={highlands.src} width={highlands.width} height={highlands.height} />
        <span className="build-mini__line" />
        <span className="build-mini__line" />
        <span className="build-mini__line build-mini__line--short" />
      </div>
    );
  }

  if (page.id === "about") {
    return (
      <div className="build-mini build-mini--about">
        <MiniPhoto
          src={cabinLake.src}
          width={cabinLake.width}
          height={cabinLake.height}
          className="build-mini__photo--about"
        />
        <span className="build-mini__line build-mini__line--title" />
        <span className="build-mini__line" />
        <span className="build-mini__line build-mini__line--short" />
        <span className="build-mini__dots">
          <span />
          <span />
          <span />
        </span>
      </div>
    );
  }

  return (
    <div className="build-mini build-mini--contact">
      <span className="build-mini__line build-mini__line--title" />
      <span className="build-mini__field" />
      <span className="build-mini__field" />
      <span className="build-mini__field build-mini__field--tall" />
      <span className="build-mini__pill" />
    </div>
  );
}

/**
 * Discovered Northlight paths are mapped into an original planned site:
 * navigation rows, page compositions and connecting relationships.
 */
export function BuildStructure() {
  const rootRef = useRef<HTMLDivElement>(null);
  const live = useBuildIllustration(rootRef);

  return (
    <div
      ref={rootRef}
      className="build-ill build-structure"
      data-live={live ? "true" : "false"}
      aria-hidden="true"
    >
      <svg
        className="build-structure__links"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        {STRUCTURE_LINKS.map((link, index) => (
          <path
            key={`${link.from}-${link.to}`}
            className="build-structure__link"
            d={linkPath(link.from, link.to)}
            pathLength={1}
            style={timingStyle(1.05 + index * 0.1)}
          />
        ))}
      </svg>

      <div className="build-structure__top">
        <section className="build-structure__panel build-structure__panel--source">
          <header className="build-structure__panel-head">
            <span className="build-structure__domain">northlight.press</span>
            <span className="build-structure__tag">discovered</span>
          </header>
          <ul className="build-structure__rows">
            {STRUCTURE_SOURCE_ROWS.map((row, index) => (
              <li
                key={row.path}
                className="build-structure__row build-structure__row--source"
                style={timingStyle(0.05 + index * 0.06)}
              >
                <span className="build-structure__dot" />
                <span className="build-structure__path">{row.path}</span>
                <span className="build-structure__name">{row.title}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="build-structure__panel build-structure__panel--plan">
          <header className="build-structure__panel-head">
            <span className="build-structure__domain">{PLANNED_SITE.domain}</span>
            <span className="build-structure__tag">planned</span>
          </header>
          <ul className="build-structure__rows">
            {PLANNED_SITE.pages.map((page, index) => (
              <li
                key={page.id}
                className={`build-structure__row build-structure__row--plan${
                  page.sourcePaths.length === 0 ? " build-structure__row--new" : ""
                }`}
                style={timingStyle(1.7 + index * 0.14)}
              >
                <span className="build-structure__dot" />
                <span className="build-structure__name">{page.title}</span>
                <span className="build-structure__path">{page.path}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="build-structure__pages">
        <div className="build-structure__rail" aria-hidden="true">
          <span className="build-structure__rail-line" />
          {PLANNED_SITE.pages.map((page, index) => (
            <span
              key={page.id}
              className="build-structure__rail-dot"
              style={timingStyle(4.85 + index * 0.1)}
            />
          ))}
        </div>
        <div className="build-structure__grid">
          {PLANNED_SITE.pages.map((page, index) => (
            <article
              key={page.id}
              className="build-structure__page"
              style={timingStyle(3.45 + index * 0.2)}
            >
              <PageMock page={page} />
              <span className="build-structure__page-title">{page.title}</span>
              <span className="build-structure__page-path">{page.path}</span>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}

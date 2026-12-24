import { useRef } from "react";
import { useBuildIllustration } from "../hooks/use-build-illustration";
import {
  PLANNED_SITE,
  type PlannedPage,
  type PlannedPageId,
  SHOWCASE_PHOTO,
  STRUCTURE_ROUTES,
} from "./build-your-own-data";
import { type ShowcaseStyle, timingStyle } from "./showcase-style";

const NAV_ITEMS: readonly { id: PlannedPageId; label: string }[] = [
  { id: "home", label: "Home" },
  { id: "work", label: "Work" },
  { id: "journal", label: "Journal" },
  { id: "about", label: "About" },
  { id: "contact", label: "Contact" },
];

const PAGE_START = 3;
const PAGE_STEP = 2.2;
const PAGE_DURATION = 2.5;

function PageNav({ active }: { active: PlannedPageId }) {
  return (
    <div className="build-page__nav">
      <span className="build-page__wordmark">Tidewater</span>
      <span className="build-page__links">
        {NAV_ITEMS.map((item) => (
          <span
            key={item.id}
            className={`build-page__link${item.id === active ? " build-page__link--active" : ""}`}
          >
            {item.label}
          </span>
        ))}
      </span>
    </div>
  );
}

function Photo({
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
      className={className ? `build-page__photo ${className}` : "build-page__photo"}
      src={src}
      width={width}
      height={height}
      alt=""
      loading="lazy"
      decoding="async"
    />
  );
}

function HomePage() {
  const { stillWater } = SHOWCASE_PHOTO;
  return (
    <div className="build-page build-page--home">
      <PageNav active="home" />
      <div className="build-page__body build-page__body--home">
        <Photo
          src={stillWater.src}
          width={stillWater.width}
          height={stillWater.height}
          className="build-page__hero-photo"
        />
        <div className="build-page__hero-copy">
          <span className="build-page__eyebrow">Coastal notes</span>
          <h3 className="build-page__heading build-page__heading--hero">
            Notes from the north coast
          </h3>
          <span className="build-page__cta">Read the journal</span>
        </div>
      </div>
    </div>
  );
}

function WorkPage() {
  const { quietArchitecture, desertForms, northAtlantic, cabinLake } = SHOWCASE_PHOTO;
  const projects = [
    { photo: quietArchitecture, title: "Quiet architecture" },
    { photo: desertForms, title: "Desert forms" },
    { photo: northAtlantic, title: "North Atlantic" },
    { photo: cabinLake, title: "Cabin lake" },
  ] as const;
  return (
    <div className="build-page build-page--work">
      <PageNav active="work" />
      <div className="build-page__body">
        <div className="build-page__head">
          <span className="build-page__eyebrow">Selected work</span>
          <h3 className="build-page__heading">Projects</h3>
        </div>
        <div className="build-page__work-grid">
          {projects.map((project) => (
            <div key={project.title} className="build-page__work-item">
              <Photo
                src={project.photo.src}
                width={project.photo.width}
                height={project.photo.height}
              />
              <span>{project.title}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function JournalPage() {
  const { highlands, stillWater, cabinLake } = SHOWCASE_PHOTO;
  const articles = [
    { photo: highlands, title: "Light, land, and the space between", meta: "Issue 04" },
    { photo: stillWater, title: "A slow journal of the coast", meta: "Field notes" },
    { photo: cabinLake, title: "Rooms that ask you to listen", meta: "Essay" },
  ] as const;
  return (
    <div className="build-page build-page--journal">
      <PageNav active="journal" />
      <div className="build-page__body">
        <div className="build-page__head">
          <span className="build-page__eyebrow">Journal</span>
          <h3 className="build-page__heading">Field notes</h3>
        </div>
        <ul className="build-page__journal-list">
          {articles.map((article) => (
            <li key={article.title} className="build-page__journal-item">
              <Photo
                src={article.photo.src}
                width={article.photo.width}
                height={article.photo.height}
                className="build-page__thumb"
              />
              <span className="build-page__journal-copy">
                <span className="build-page__journal-title">{article.title}</span>
                <span className="build-page__journal-meta">{article.meta}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function AboutPage() {
  const { cabinLake } = SHOWCASE_PHOTO;
  return (
    <div className="build-page build-page--about">
      <PageNav active="about" />
      <div className="build-page__body">
        <div className="build-page__head">
          <span className="build-page__eyebrow">About</span>
          <h3 className="build-page__heading">Tidewater Studio</h3>
        </div>
        <div className="build-page__about">
          <div className="build-page__about-copy">
            <p>
              We publish slow stories about places, light and architecture from the north coast.
            </p>
            <span className="build-page__meta">Field notes · Since 2024</span>
          </div>
          <Photo
            src={cabinLake.src}
            width={cabinLake.width}
            height={cabinLake.height}
            className="build-page__about-photo"
          />
        </div>
      </div>
    </div>
  );
}

function ContactPage() {
  return (
    <div className="build-page build-page--contact">
      <PageNav active="contact" />
      <div className="build-page__body">
        <div className="build-page__head">
          <span className="build-page__eyebrow">Contact</span>
          <h3 className="build-page__heading">Say hello</h3>
        </div>
        <p className="build-page__contact-lede">hello@tidewater.studio · North coast</p>
        <div className="build-page__form">
          <div className="build-page__field">
            <span className="build-page__label">Name</span>
            <span className="build-page__input">Your name</span>
          </div>
          <div className="build-page__field">
            <span className="build-page__label">Email</span>
            <span className="build-page__input">you@example.com</span>
          </div>
          <div className="build-page__field build-page__field--message">
            <span className="build-page__label">Message</span>
            <span className="build-page__input">Tell us about your project</span>
          </div>
          <span className="build-page__submit">Send message</span>
        </div>
      </div>
    </div>
  );
}

function PagePreview({ page }: { page: PlannedPage }) {
  if (page.id === "home") return <HomePage />;
  if (page.id === "work") return <WorkPage />;
  if (page.id === "journal") return <JournalPage />;
  if (page.id === "about") return <AboutPage />;
  return <ContactPage />;
}

/**
 * Discovered route relationships are mapped into an original planned site,
 * then each planned page is presented sequentially in one consistent
 * preview frame. The pages are static wireframes, not generated routes.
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
      <section className="build-structure__stage build-structure__stage--mapping">
        <div className="build-structure__mapping">
          <div className="build-structure__mapping-head">
            <span>northlight.press</span>
            <span>tidewater.studio</span>
          </div>
          <ul className="build-structure__routes">
            {STRUCTURE_ROUTES.map((route, index) => (
              <li
                key={route.from}
                className="build-structure__route"
                style={timingStyle(0.2 + index * 0.25)}
              >
                <span className="build-structure__route-path">{route.from}</span>
                <svg
                  className="build-structure__route-connector"
                  viewBox="0 0 100 20"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <path
                    className="build-structure__route-line"
                    d="M 2 10 L 98 10"
                    pathLength={1}
                    style={timingStyle(1 + index * 0.2)}
                  />
                  <path
                    className="build-structure__route-arrow"
                    d="M 90 4 L 98 10 L 90 16"
                    pathLength={1}
                    style={timingStyle(1.2 + index * 0.2)}
                  />
                </svg>
                <span className="build-structure__route-path build-structure__route-path--to">
                  {route.to}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="build-structure__stage build-structure__stage--preview">
        <div className="build-structure__preview-frame">
          <header className="build-structure__preview-bar">
            <span className="build-structure__dots">
              <span />
              <span />
              <span />
            </span>
            <span className="build-structure__preview-url">{PLANNED_SITE.domain}</span>
            <span className="build-structure__preview-routes">
              {PLANNED_SITE.pages.map((page, index) => {
                const last = index === PLANNED_SITE.pages.length - 1;
                return (
                  <span
                    key={page.id}
                    className={`build-structure__preview-route${
                      last ? " build-structure__preview-route--last" : ""
                    }`}
                    style={
                      {
                        "--page-delay": `${PAGE_START + index * PAGE_STEP}s`,
                        "--page-duration": `${PAGE_DURATION}s`,
                      } as ShowcaseStyle
                    }
                  >
                    {page.path}
                  </span>
                );
              })}
            </span>
          </header>
          <div className="build-structure__preview-body">
            {PLANNED_SITE.pages.map((page, index) => {
              const last = index === PLANNED_SITE.pages.length - 1;
              return (
                <article
                  key={page.id}
                  className={`build-structure__page-preview${
                    last ? " build-structure__page-preview--last" : ""
                  }`}
                  style={
                    {
                      "--page-delay": `${PAGE_START + index * PAGE_STEP}s`,
                      "--page-duration": `${PAGE_DURATION}s`,
                    } as ShowcaseStyle
                  }
                >
                  <PagePreview page={page} />
                </article>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}

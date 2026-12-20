import { copy } from "~/config/copy";
import type { CrawlSection } from "~/db/schema";
import type { CrawlPageDetail } from "~/features/scrape/types/crawl";
import { crawlStatusMark, crawlStatusText } from "./crawl-page-status";

export interface HeadingKeyItem {
  id?: string;
  level?: number | null;
  text: string;
}

const headingKeyMap = new WeakMap<HeadingKeyItem, string>();
const sectionKeyMap = new WeakMap<CrawlSection, string>();

export function getHeadingKey(
  heading: HeadingKeyItem,
  seenOccurrences?: Map<string, number>,
): string {
  const rawKey = heading.id || `${heading.level ?? "h"}-${heading.text}`;
  const cached = headingKeyMap.get(heading);
  if (cached) {
    seenOccurrences?.set(cached, (seenOccurrences.get(cached) ?? 0) + 1);
    return cached;
  }
  let key = rawKey;
  if (seenOccurrences) {
    const count = seenOccurrences.get(rawKey) ?? 0;
    seenOccurrences.set(rawKey, count + 1);
    if (count > 0) key = `${rawKey}-${count}`;
  }
  headingKeyMap.set(heading, key);
  return key;
}

export function getSectionKey(
  section: CrawlSection,
  seenOccurrences?: Map<string, number>,
): string {
  const rawKey = section.id || `${section.title ?? "section"}-${section.text.slice(0, 48)}`;
  const cached = sectionKeyMap.get(section);
  if (cached) {
    seenOccurrences?.set(cached, (seenOccurrences.get(cached) ?? 0) + 1);
    return cached;
  }
  let key = rawKey;
  if (seenOccurrences) {
    const count = seenOccurrences.get(rawKey) ?? 0;
    seenOccurrences.set(rawKey, count + 1);
    if (count > 0) key = `${rawKey}-${count}`;
  }
  sectionKeyMap.set(section, key);
  return key;
}

export function getItemKey(item: string, seenOccurrences?: Map<string, number>): string {
  if (!seenOccurrences) return item;
  const count = seenOccurrences.get(item) ?? 0;
  seenOccurrences.set(item, count + 1);
  return count === 0 ? item : `${item}-${count}`;
}

/** Shows one lazily loaded page result from persisted crawl data. */
export function CrawlPageDetailView({ page }: { page: CrawlPageDetail }) {
  const content = page.content;
  const headingLevels =
    content?.headingLevels ?? content?.headings.map((text) => ({ level: null, text })) ?? [];
  const sections = content?.sections ?? [];
  const internalLinks = content?.internalLinks ?? [];
  const externalLinks = content?.externalLinks ?? [];
  const showSplit = Boolean(content && (content.internalLinks || content.externalLinks));
  const headingOccurrences = new Map<string, number>();
  const sectionOccurrences = new Map<string, number>();
  const imageOccurrences = new Map<string, number>();

  return (
    <div className="crawl-detail">
      <div className="crawl-detail__status-row">
        <span className={`crawl-status crawl-status--${page.status}`}>
          <span aria-hidden="true">{crawlStatusMark(page.status)}</span>
          {crawlStatusText(page.status)}
        </span>
        {page.httpStatus !== null ? (
          <span className="crawl-detail__http">HTTP {page.httpStatus}</span>
        ) : null}
        <span className="crawl-detail__http">depth {page.depth}</span>
      </div>
      <h3 className="crawl-detail__title">{page.title ?? copy.crawlResult.pageFallbackTitle}</h3>
      <p className="crawl-detail__url">{page.url}</p>

      {page.status === "queued" ? (
        <p className="crawl-detail__notice">{copy.crawlResult.queuedNote}</p>
      ) : null}
      {page.status === "skipped" ? (
        <p className="crawl-detail__notice">
          {copy.crawlResult.skippedNote}
          {page.error ? ` ${page.error}` : ""}
        </p>
      ) : null}
      {page.status === "failed" && page.error ? (
        <p role="alert" className="crawl-detail__notice crawl-detail__notice--error">
          {page.error}
        </p>
      ) : null}

      {content ? (
        <>
          <section className="crawl-detail__section">
            <h4>{copy.crawlResult.overviewLabel}</h4>
            <p>{content.description ?? copy.crawlResult.descriptionUnavailable}</p>
          </section>

          <section className="crawl-detail__section">
            <h4>{copy.crawlResult.headingsLabel}</h4>
            {headingLevels.length === 0 ? (
              <p className="crawl-detail__muted">{copy.crawlResult.noHeadings}</p>
            ) : (
              <ul className="crawl-detail__headings">
                {headingLevels.map((heading) => (
                  <li key={getHeadingKey(heading, headingOccurrences)}>
                    <span className="crawl-detail__heading-level">
                      {typeof heading.level === "number" ? `H${heading.level}` : "H?"}
                    </span>
                    <span>{heading.text}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="crawl-detail__section">
            <h4>{copy.crawlResult.contentLabel}</h4>
            {sections.length > 0 ? (
              <div className="crawl-detail__sections">
                {sections.map((section, position) => (
                  <details
                    key={getSectionKey(section, sectionOccurrences)}
                    open={position === 0}
                    className="crawl-detail__disclosure"
                  >
                    <summary>{section.title ?? copy.crawlResult.sectionUntitled}</summary>
                    <div className="crawl-detail__section-body">{section.text}</div>
                  </details>
                ))}
              </div>
            ) : (
              <div className="crawl-detail__body">{content.text}</div>
            )}
          </section>

          <section className="crawl-detail__section">
            <h4>{copy.crawlResult.linksLabel}</h4>
            {showSplit ? (
              <div className="crawl-detail__sections">
                <details className="crawl-detail__disclosure">
                  <summary>{copy.crawlResult.internalLinks(internalLinks.length)}</summary>
                  <LinkList links={internalLinks} />
                </details>
                <details className="crawl-detail__disclosure">
                  <summary>{copy.crawlResult.externalLinks(externalLinks.length)}</summary>
                  <LinkList links={externalLinks} />
                </details>
              </div>
            ) : content.links.length > 0 ? (
              <details className="crawl-detail__disclosure">
                <summary>{copy.crawlResult.allLinks(content.links.length)}</summary>
                <LinkList links={content.links} />
              </details>
            ) : (
              <p className="crawl-detail__muted">{copy.crawlResult.noLinks}</p>
            )}
          </section>

          <section className="crawl-detail__section">
            <h4>{copy.crawlResult.imagesLabel(content.images.length)}</h4>
            {content.images.length === 0 ? (
              <p className="crawl-detail__muted">{copy.crawlResult.noImages}</p>
            ) : (
              <details className="crawl-detail__disclosure">
                <summary>{copy.crawlResult.viewImages}</summary>
                <ul className="crawl-detail__link-list">
                  {content.images.slice(0, 20).map((image) => (
                    <li
                      key={getItemKey(image, imageOccurrences)}
                      className="crawl-detail__link-item"
                    >
                      {image}
                    </li>
                  ))}
                  {content.images.length > 20 ? (
                    <li>{copy.crawlResult.moreItems(content.images.length - 20)}</li>
                  ) : null}
                </ul>
              </details>
            )}
          </section>

          <section className="crawl-detail__section">
            <h4>{copy.crawlResult.uiElementsLabel}</h4>
            <p className="crawl-detail__muted">
              {content.patterns.length > 0
                ? content.patterns.join(", ")
                : copy.crawlResult.noPatterns}{" "}
              {copy.crawlResult.observedNote}
            </p>
          </section>
        </>
      ) : null}
    </div>
  );
}

function LinkList({ links }: { links: string[] }) {
  if (links.length === 0) return <p className="crawl-detail__muted">{copy.crawlResult.noLinks}</p>;
  const occurrences = new Map<string, number>();
  return (
    <ul className="crawl-detail__link-list">
      {links.slice(0, 20).map((link) => (
        <li key={getItemKey(link, occurrences)} className="crawl-detail__link-item">
          <a href={link} target="_blank" rel="noopener noreferrer">
            {link}
          </a>
        </li>
      ))}
      {links.length > 20 ? <li>{copy.crawlResult.moreItems(links.length - 20)}</li> : null}
    </ul>
  );
}

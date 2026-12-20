import type { CrawlStoredPage } from "~/features/scrape/types/crawl";
import { shortCrawlLabel } from "./relations";

interface SharedNavigationTarget {
  url: string;
  label: string;
  sources: string[];
}

interface BlueprintLinkEdge {
  from: string;
  to: string;
}

export interface BlueprintNavigation {
  shared: SharedNavigationTarget[];
  pageSpecific: BlueprintLinkEdge[];
  linkSources: string[];
}

function outgoingOf(row: CrawlStoredPage): ReadonlyArray<string> {
  return row.content?.outgoingPages ?? [];
}

/**
 * Groups links that appear on every other page carrying link evidence. The
 * element that rendered a link is not recorded, so groups are stated as
 * repeated links rather than verified navigation components.
 */
export function deriveSharedNavigation(pages: ReadonlyArray<CrawlStoredPage>): BlueprintNavigation {
  const rows = pages.filter((row) => row.status === "completed" && row.content !== null);
  const linkSources = rows.filter((row) => outgoingOf(row).length > 0);
  const sourcesByTarget = new Map<string, string[]>();
  for (const row of linkSources) {
    for (const target of outgoingOf(row)) {
      if (target === row.url) continue;
      const sources = sourcesByTarget.get(target);
      if (sources) sources.push(row.url);
      else sourcesByTarget.set(target, [row.url]);
    }
  }
  const shared: SharedNavigationTarget[] = [];
  if (linkSources.length >= 2) {
    for (const [url, sources] of sourcesByTarget) {
      const eligible = linkSources.filter((row) => row.url !== url).length;
      if (sources.length < 2 || sources.length !== eligible) continue;
      const target = rows.find((row) => row.url === url);
      shared.push({
        url,
        label: shortCrawlLabel(target?.title ?? null, url),
        sources: [...sources].sort(),
      });
    }
  }
  shared.sort((a, b) => a.url.localeCompare(b.url));

  const sharedUrls = new Set(shared.map((target) => target.url));
  const pageSpecific: BlueprintLinkEdge[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    for (const target of outgoingOf(row)) {
      if (target === row.url || sharedUrls.has(target)) continue;
      const key = `${row.url} -> ${target}`;
      if (seen.has(key)) continue;
      seen.add(key);
      pageSpecific.push({ from: row.url, to: target });
    }
  }
  pageSpecific.sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
  return {
    shared,
    pageSpecific,
    linkSources: linkSources.map((row) => row.url).sort(),
  };
}

import { BrandLoading } from "~/components/brand/brand-loading";
import { copy } from "~/config/copy";

/** Workspace route loading: centered Crawlsel mark inside the main content area. */
export function HistoryPending() {
  return <BrandLoading label={copy.history.loading} />;
}

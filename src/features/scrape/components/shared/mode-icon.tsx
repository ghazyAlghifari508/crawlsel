import { CodeIcon, FileTextIcon, ImageSquareIcon, TreeStructureIcon } from "@phosphor-icons/react";
import type { ScrapeMode } from "~/features/scrape/types/status";

const MODE_ICONS = {
  crawl: TreeStructureIcon,
  design: FileTextIcon,
  html: CodeIcon,
  images: ImageSquareIcon,
} as const;

/** One icon per extraction mode, shared by every mode selector. */
export function ModeIcon({ mode, size = 16 }: { mode: ScrapeMode; size?: number }) {
  const Icon = MODE_ICONS[mode];
  return <Icon size={size} weight="bold" aria-hidden="true" />;
}

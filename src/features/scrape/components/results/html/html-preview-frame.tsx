import { useLayoutEffect, useRef, useState } from "react";
import { SCRAPE_DESKTOP_HEIGHT, SCRAPE_DESKTOP_WIDTH } from "~/features/scrape/types/limits";

export interface PreviewViewport {
  width: number;
  height: number;
}

export interface HtmlPreviewFrameProps {
  html: string;
  title: string;
  /** Capture viewport, so media queries and `vh` units evaluate as captured. */
  viewport?: PreviewViewport | null;
}

const DEFAULT_VIEWPORT: PreviewViewport = {
  width: SCRAPE_DESKTOP_WIDTH,
  height: SCRAPE_DESKTOP_HEIGHT,
};

/** Ensures missing or malformed historical viewport metadata never breaks scaling. */
function normalizePreviewViewport(viewport: PreviewViewport | null | undefined): PreviewViewport {
  const width =
    viewport && Number.isFinite(viewport.width) && viewport.width >= 1
      ? Math.round(viewport.width)
      : DEFAULT_VIEWPORT.width;
  const height =
    viewport && Number.isFinite(viewport.height) && viewport.height >= 1
      ? Math.round(viewport.height)
      : DEFAULT_VIEWPORT.height;
  return { width, height };
}

/**
 * Renders the stored preview at its original capture viewport and scales it
 * down to fit the available workspace width. The frame stays out of normal
 * layout flow, script-free, and opaque-origin (`sandbox=""`).
 */
export function HtmlPreviewFrame({ html, title, viewport }: HtmlPreviewFrameProps) {
  const safeViewport = normalizePreviewViewport(viewport);
  const stageRef = useRef<HTMLDivElement>(null);
  const [availableWidth, setAvailableWidth] = useState<number | null>(null);

  useLayoutEffect(() => {
    const element = stageRef.current;
    if (!element) return;

    const updateWidth = (nextWidth: number) => {
      // Hidden tab panels measure zero; keep the last visible width.
      if (!Number.isFinite(nextWidth) || nextWidth <= 0) return;
      setAvailableWidth((previous) =>
        previous !== null && Math.abs(previous - nextWidth) < 0.5 ? previous : nextWidth,
      );
    };

    const initialWidth = element.clientWidth;
    if (initialWidth > 0) updateWidth(initialWidth);

    if (typeof ResizeObserver === "undefined") {
      if (initialWidth <= 0) updateWidth(safeViewport.width);
      return;
    }

    const observer = new ResizeObserver(([entry]) => {
      if (entry) updateWidth(entry.contentRect.width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [safeViewport.width]);

  const effectiveWidth = availableWidth ?? safeViewport.width;
  const scale = Math.min(1, effectiveWidth / safeViewport.width);
  const scaledWidth = safeViewport.width * scale;
  const scaledHeight = safeViewport.height * scale;

  return (
    <div className="html-preview__viewport">
      <div
        ref={stageRef}
        className="html-preview__stage"
        style={
          availableWidth === null
            ? { aspectRatio: `${safeViewport.width} / ${safeViewport.height}` }
            : { height: scaledHeight }
        }
      >
        <div className="html-preview__canvas" style={{ width: scaledWidth, height: scaledHeight }}>
          <iframe
            title={title}
            className="html-preview__frame"
            srcDoc={html}
            sandbox=""
            referrerPolicy="no-referrer"
            data-testid="html-result-preview-frame"
            style={{
              width: safeViewport.width,
              height: safeViewport.height,
              transform: `scale(${scale})`,
            }}
          />
        </div>
      </div>
    </div>
  );
}

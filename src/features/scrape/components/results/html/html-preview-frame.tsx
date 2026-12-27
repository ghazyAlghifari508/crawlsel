import { useEffect, useRef, useState } from "react";

export interface HtmlPreviewFrameProps {
  html: string;
  title: string;
  /** Capture viewport, so media queries and `vh` units evaluate as captured. */
  viewport: { width: number; height: number };
}

/**
 * Renders the preview at the capture viewport and scales it down to fit. The
 * frame stays script-free and opaque-origin (`sandbox=""`).
 */
export function HtmlPreviewFrame({ html, title, viewport }: HtmlPreviewFrameProps) {
  const container = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(viewport.width);

  useEffect(() => {
    const element = container.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      // A hidden tab panel measures zero; keep the last visible width.
      if (entry && entry.contentRect.width > 0) setWidth(entry.contentRect.width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const scale = Math.min(1, width / viewport.width);

  return (
    <div
      ref={container}
      className="html-preview__viewport"
      style={{ maxWidth: viewport.width, height: viewport.height * scale }}
    >
      <iframe
        title={title}
        className="html-preview__frame"
        srcDoc={html}
        sandbox=""
        referrerPolicy="no-referrer"
        data-testid="html-result-preview-frame"
        style={{ width: viewport.width, height: viewport.height, transform: `scale(${scale})` }}
      />
    </div>
  );
}

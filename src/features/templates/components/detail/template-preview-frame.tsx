import { useLayoutEffect, useRef, useState } from "react";

export const TEMPLATE_DEVICES = {
  Desktop: 1440,
  Tablet: 768,
  Mobile: 390,
} as const;

export type TemplateDevice = keyof typeof TEMPLATE_DEVICES;

export function calculateTemplateViewport(width: number, height: number, device: TemplateDevice) {
  const viewportWidth = TEMPLATE_DEVICES[device];
  const scale = Math.min(1, Math.max(1, width) / viewportWidth);
  const viewportHeight = Math.max(1, Math.ceil(height / scale));
  return {
    viewportWidth,
    viewportHeight,
    scale,
    width: viewportWidth * scale,
    height: viewportHeight * scale,
  };
}

export function TemplatePreviewFrame({
  html,
  title,
  device,
}: {
  html: string;
  title: string;
  device: TemplateDevice;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 1, height: 1 });
  useLayoutEffect(() => {
    const element = stage.current;
    if (!element) return;
    function update() {
      if (element && element.clientWidth > 0 && element.clientHeight > 0) {
        setSize({ width: element.clientWidth, height: element.clientHeight });
      }
    }
    update();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    observer?.observe(element);
    window.addEventListener("resize", update);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", update);
    };
  }, []);
  const viewport = calculateTemplateViewport(size.width, size.height, device);
  return (
    <div className="tpl-html-stage" ref={stage}>
      <div className="tpl-html-canvas" style={{ width: viewport.width, height: viewport.height }}>
        <iframe
          title={title}
          srcDoc={html}
          sandbox=""
          referrerPolicy="no-referrer"
          style={{
            width: viewport.viewportWidth,
            height: viewport.viewportHeight,
            transform: `scale(${viewport.scale})`,
          }}
        />
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from "react";
import { IMAGES_SHOWCASE } from "./showcase-data";
import type { ShowcaseStyle } from "./showcase-style";

const IMAGES = IMAGES_SHOWCASE.images;
const FLIGHT_START_SECONDS = 0.6;
const FLIGHT_STAGGER_SECONDS = 0.7;
const FLIGHT_DELAYS = IMAGES.map(
  (_, index) => FLIGHT_START_SECONDS + index * FLIGHT_STAGGER_SECONDS,
);

interface Flight {
  fromX: number;
  fromY: number;
  fromW: number;
  fromH: number;
  toX: number;
  toY: number;
  toW: number;
  toH: number;
}

function flightStyle(flight: Flight, delay: number): ShowcaseStyle {
  return {
    "--from-x": `${flight.fromX}px`,
    "--from-y": `${flight.fromY}px`,
    "--from-w": `${flight.fromW}px`,
    "--from-h": `${flight.fromH}px`,
    "--to-x": `${flight.toX}px`,
    "--to-y": `${flight.toY}px`,
    "--to-w": `${flight.toW}px`,
    "--to-h": `${flight.toH}px`,
    "--delay": `${delay}s`,
  };
}

/**
 * Image discovery and collection. Source anchors sit on the real gallery
 * screenshot; each thumbnail lifts from its measured source rectangle and
 * lands in the collection using a shared-element transition.
 */
export function ShowcaseImages({ reduced }: { reduced: boolean }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const anchorRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const targetRefs = useRef<Array<HTMLImageElement | null>>([]);
  const [flights, setFlights] = useState<Flight[] | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (reduced) {
      setReady(true);
      return;
    }
    const stage = stageRef.current;
    if (!stage) return;
    let cancelled = false;

    const measure = () => {
      const base = stage.getBoundingClientRect();
      const next: Flight[] = [];
      for (let index = 0; index < IMAGES.length; index += 1) {
        const anchor = anchorRefs.current[index]?.getBoundingClientRect();
        const target = targetRefs.current[index]?.getBoundingClientRect();
        if (!anchor || !target) return;
        next.push({
          fromX: anchor.left - base.left,
          fromY: anchor.top - base.top,
          fromW: anchor.width,
          fromH: anchor.height,
          toX: target.left - base.left,
          toY: target.top - base.top,
          toW: target.width,
          toH: target.height,
        });
      }
      if (!cancelled) setFlights(next);
    };

    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(stage);

    const decoded = Promise.all(
      IMAGES.map((image) => {
        const probe = new Image();
        probe.src = image.src;
        return probe.decode().catch(() => undefined);
      }),
    );
    const timeout = Promise.withResolvers<void>();
    window.setTimeout(timeout.resolve, 800);
    void Promise.race([decoded, timeout.promise]).then(() => {
      if (cancelled) return;
      measure();
      setReady(true);
    });

    return () => {
      cancelled = true;
      observer?.disconnect();
    };
  }, [reduced]);

  return (
    <div ref={stageRef} className="showcase-images" data-ready={ready ? "true" : "false"}>
      <figure className="showcase-images__source">
        <div className="showcase-images__frame">
          <img
            className="showcase-images__screenshot"
            src={IMAGES_SHOWCASE.screenshot.src}
            width={IMAGES_SHOWCASE.screenshot.width}
            height={IMAGES_SHOWCASE.screenshot.height}
            alt={IMAGES_SHOWCASE.screenshot.alt}
            decoding="async"
          />
          {IMAGES.map((image, index) => {
            const style: ShowcaseStyle = {
              left: `${image.anchor.x}%`,
              top: `${image.anchor.y}%`,
              width: `${image.anchor.w}%`,
              height: `${image.anchor.h}%`,
              "--delay": `${0.35 + index * 0.1}s`,
            };
            return (
              <span
                key={image.filename}
                ref={(element) => {
                  anchorRefs.current[index] = element;
                }}
                className="showcase-images__anchor"
                style={style}
                aria-hidden="true"
              >
                <span className="showcase-images__anchor-index">{index + 1}</span>
              </span>
            );
          })}
        </div>
      </figure>

      <section className="showcase-images__card-shell" aria-label="Collected images">
        <div className="showcase-images__card-head">
          <span className="showcase-images__card-file">images</span>
          <span className="showcase-images__card-meta">{IMAGES.length} files</span>
        </div>
        <ul className="showcase-images__collection">
          {IMAGES.map((image, index) => {
            const cardStyle: ShowcaseStyle = { "--delay": `${FLIGHT_DELAYS[index]}s` };
            return (
              <li key={image.filename} className="showcase-images__card" style={cardStyle}>
                <div className="showcase-images__thumb-frame">
                  <img
                    ref={(element) => {
                      targetRefs.current[index] = element;
                    }}
                    className="showcase-images__thumb"
                    src={image.src}
                    alt={image.alt}
                    width={image.width}
                    height={image.height}
                    decoding="async"
                  />
                </div>
                <div className="showcase-images__meta">
                  <span className="showcase-images__filename">{image.filename}</span>
                  <span className="showcase-images__facts">
                    {image.format} · {image.width}×{image.height}
                  </span>
                  <span className="showcase-images__origin">
                    {IMAGES_SHOWCASE.sourceLabel}
                    {image.sourcePath}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {ready && !reduced
        ? IMAGES.map((image, index) => {
            const flight = flights?.[index];
            if (!flight) return null;
            return (
              <img
                key={`flight-${image.filename}`}
                className="showcase-images__fly"
                src={image.src}
                alt=""
                aria-hidden="true"
                style={flightStyle(flight, FLIGHT_DELAYS[index])}
              />
            );
          })
        : null}
    </div>
  );
}

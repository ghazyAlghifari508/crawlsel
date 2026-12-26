import { type RefObject, useEffect, useRef, useState } from "react";
import { useLive } from "~/components/ui/knowns/illustrations/use-in-view";
import { PageContainer } from "~/components/ui/page-container";
import type { InspirationWebsite } from "~/features/inspiration/types";
import { INSPIRATION_ROWS, type InspirationRow } from "./inspiration-data";

/** Calm editorial drift; the CSS loop is measured so this speed holds at every width. */
const MARQUEE_SPEED_PX_PER_SECOND = 16;

/**
 * Copies of each sequence inside one track. Three keep the loop seamless on
 * ultra-wide viewports; the extra copies are hidden from assistive technology.
 */
const LOOP_COPIES = [0, 1, 2] as const;

/**
 * UI-08 landing section: a curated exhibition of real website references.
 * Motion is CSS-only; this module measures the loop distance so both rows keep
 * the same pixel speed, and owns the pause toggle plus the viewport gate.
 */
export function InspirationShowcase() {
  const galleryRef = useRef<HTMLDivElement | null>(null);
  const { live } = useLive(galleryRef);
  const [paused, setPaused] = useState(false);

  return (
    <section className="inspiration" aria-labelledby="inspiration-title">
      <PageContainer>
        <header className="inspiration__head">
          <h2 id="inspiration-title" className="inspiration__title">
            Inspiration is everywhere.
          </h2>
          <p className="inspiration__lead">
            Explore SaaS websites, portfolios, online stores, and editorial sites. Bring the
            references that inspire you into your next project.
          </p>
        </header>
      </PageContainer>

      <div
        ref={galleryRef}
        className="inspiration__gallery"
        data-live={live && !paused ? "true" : "false"}
      >
        <button
          type="button"
          className="inspiration__toggle"
          aria-pressed={paused}
          onClick={() => setPaused((value) => !value)}
        >
          Pause gallery motion
        </button>
        <div className="inspiration__rows">
          {INSPIRATION_ROWS.map((row) => (
            <MarqueeRow key={row.id} row={row} />
          ))}
        </div>
      </div>
    </section>
  );
}

function MarqueeRow({ row }: { row: InspirationRow }) {
  const trackRef = useRef<HTMLUListElement | null>(null);
  useMarqueeDuration(trackRef);

  return (
    <div className={`inspiration-row inspiration-row--${row.id}`}>
      <ul ref={trackRef} className="inspiration-row__track">
        {LOOP_COPIES.map((copy) =>
          row.references.map((reference) => (
            <InspirationItem
              key={`${copy}-${reference.slug}`}
              reference={reference}
              duplicate={copy > 0}
            />
          )),
        )}
      </ul>
    </div>
  );
}

function InspirationItem({
  reference,
  duplicate,
}: {
  reference: InspirationWebsite;
  duplicate: boolean;
}) {
  return (
    <li className="inspiration-row__item" aria-hidden={duplicate ? "true" : undefined}>
      <img
        className="inspiration-row__image"
        src={reference.thumbnail.src}
        alt={duplicate ? "" : reference.thumbnail.alt}
        width={reference.thumbnail.width}
        height={reference.thumbnail.height}
        loading="lazy"
        decoding="async"
        draggable={false}
      />
    </li>
  );
}

/**
 * Sets the animation duration from the measured loop distance so the row
 * always travels at MARQUEE_SPEED_PX_PER_SECOND, including after a breakpoint
 * change resizes the screenshots.
 */
function useMarqueeDuration(trackRef: RefObject<HTMLUListElement | null>) {
  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;

    const update = () => {
      const loopDistance = track.offsetWidth / LOOP_COPIES.length;
      if (loopDistance <= 0) return;
      track.style.setProperty(
        "--inspiration-duration",
        `${(loopDistance / MARQUEE_SPEED_PX_PER_SECOND).toFixed(2)}s`,
      );
    };

    update();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", update);
      return () => window.removeEventListener("resize", update);
    }
    const observer = new ResizeObserver(update);
    observer.observe(track);
    return () => observer.disconnect();
  }, [trackRef]);
}

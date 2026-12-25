"use client";
/** @registry name="footer-wordmark" type="block" title="Footer wordmark" description="Marketing footer that ends in the brand word set as wide as the page and cropped at the bottom edge, fading out. A quiet row of links, text-only socials and the legal line sit above it. No JavaScript." */

/**
 * FooterWordmark: links and the legal line, then the brand word at the full width of the container, cropped
 * by the page bottom. The size comes from the container width and the length of the word (CSS only), so it
 * fits at 390px and at 1440px without a resize listener.
 *
 * Local adaptation of the Knowns UI registry component: the project supplies the brand lockup and grouped
 * navigation, the wordmark uses the Wonder heading family with a solid foreground colour, and the classes
 * map to the landing footer's own CSS. The responsive measurement and crop mechanism is unchanged.
 */
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { cn } from "~/lib/knowns/utils";
import {
  FooterBrand,
  FooterColumn,
  FooterLegal,
  FooterLink,
  type FooterLinkColumn,
  type FooterLinkItem,
  type FooterNavigate,
  FooterSocials,
  wordmarkSize,
} from "./footer-parts";

export interface FooterWordmarkProps {
  /** The word set huge. Short brand words work best; three to eight letters. */
  word: string;
  /** A short line left of the links, e.g. "Build the part nobody else will." */
  tagline?: ReactNode;
  /** The approved brand lockup, rendered above the tagline as the home link. */
  brand?: ReactNode;
  links?: FooterLinkItem[];
  /** Grouped navigation (Product, Resources). Takes precedence over `links`. */
  groups?: FooterLinkColumn[];
  /** Text links to your profiles; no marks. */
  socials?: FooterLinkItem[];
  copyright?: ReactNode;
  legal?: FooterLinkItem[];
  /** How much of the width the word takes. 1 spans it. Default 1. */
  fill?: number;
  /** How far below the clip edge the baseline sits, in em. The crop is measured from the real baseline, so a baseline stroke is cut cleanly in any font. Default 0.14. */
  crop?: number;
  onNavigate?: FooterNavigate;
  className?: string;
}

export function FooterWordmark({
  word,
  tagline,
  brand,
  links = [],
  groups = [],
  socials = [],
  copyright,
  legal = [],
  fill = 1,
  crop = 0.14,
  onNavigate,
  className,
}: FooterWordmarkProps) {
  const cut = Math.min(0.4, Math.max(0, crop));
  const clip = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLParagraphElement>(null);
  const mark = useRef<HTMLSpanElement>(null);
  // Before the first measure (server, first paint) the clip is a close guess in em; then it is the real baseline minus `cut`.
  // Uncut Sans 600 puts the baseline 0.80em below the line-box top; with the default 0.14em crop that is 0.66em.
  const [px, setPx] = useState<number | null>(null);

  useLayoutEffect(() => {
    const box = clip.current;
    const m = mark.current;
    if (!box || !m) return;
    let cancelled = false;
    const measure = () => {
      if (cancelled) return;
      const base = m.getBoundingClientRect().bottom - box.getBoundingClientRect().top;
      const fs = Number.parseFloat(getComputedStyle(box).fontSize);
      if (base > 0 && fs > 0) setPx(Math.round((base - cut * fs) * 100) / 100);
    };
    measure();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    if (line.current) ro?.observe(line.current);
    void document.fonts?.ready.then(measure);
    return () => {
      cancelled = true;
      ro?.disconnect();
    };
  }, [cut]);

  return (
    <footer data-slot="footer-wordmark" className={cn("footer-wordmark", className)}>
      <div className="footer-wordmark__inner">
        <div className="footer-wordmark__top">
          <div className="footer-wordmark__brand">
            {brand ? (
              <FooterBrand
                brand={brand}
                label={word}
                onNavigate={onNavigate}
                className="footer-wordmark__brand-link"
              />
            ) : null}
            {tagline ? <p className="footer-wordmark__tagline">{tagline}</p> : null}
          </div>

          {groups.length > 0 ? (
            <div className="footer-wordmark__groups">
              {groups.map((group) => (
                <FooterColumn key={group.title} column={group} onNavigate={onNavigate} />
              ))}
            </div>
          ) : links.length > 0 ? (
            <nav aria-label="Footer">
              <ul className="footer-wordmark__links">
                {links.map((link) => (
                  <li key={link.href + link.label}>
                    <FooterLink link={link} onNavigate={onNavigate} />
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}
        </div>

        <div className="footer-wordmark__base">
          <FooterSocials socials={socials} onNavigate={onNavigate} />
          <FooterLegal copyright={copyright} legal={legal} onNavigate={onNavigate} />
        </div>
      </div>

      {/* The container is what the word measures itself against. */}
      <div aria-hidden="true" className="footer-wordmark__word-wrap">
        <div
          ref={clip}
          className="footer-wordmark__clip"
          style={{
            fontSize: wordmarkSize(word, fill),
            height: px === null ? "0.66em" : `${px}px`,
          }}
        >
          <p ref={line} className="footer-wordmark__word">
            {word}
            <span ref={mark} className="footer-wordmark__mark" />
          </p>
        </div>
      </div>
    </footer>
  );
}

export default FooterWordmark;

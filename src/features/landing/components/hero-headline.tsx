import { useTypewriter } from "../hooks/use-typewriter";

export const HEADLINE_PHRASES = [
  "website designs",
  "HTML source",
  "image assets",
  "entire websites",
] as const;

/**
 * Centered hero headline. "Extract" stays fixed while the highlighted phrase
 * types and deletes. Every phrase is rendered invisibly in the same grid cell
 * as the typed text, so the longest phrase reserves the width and height and
 * the headline never reflows as characters change.
 */
export function HeroHeadline() {
  const { text, animated } = useTypewriter(HEADLINE_PHRASES);

  return (
    <h1 id="landing-title" className="landing-hero__title">
      <span className="landing-hero__static" aria-hidden="true">
        Extract
      </span>{" "}
      <span className="landing-hero__dynamic" aria-hidden="true">
        {HEADLINE_PHRASES.map((phrase) => (
          <span key={phrase} className="landing-hero__sizer">
            {phrase}
          </span>
        ))}
        <span className="landing-hero__typed">
          {text}
          {animated ? <span className="landing-hero__caret" /> : null}
        </span>
      </span>{" "}
      <span className="visually-hidden">
        Extract website designs, HTML source, image assets, or entire websites.
      </span>
    </h1>
  );
}

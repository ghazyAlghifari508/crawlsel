import { useTypewriter } from "../hooks/use-typewriter";

const STATIC_HEADLINE = "The web is your reference.";
const ANIMATED_PREFIX = "Turn it into";
const HEADLINE_PHRASES = [
  "design systems.",
  "HTML source.",
  "image collections.",
  "site blueprints.",
] as const;

const SIZER_PHRASE = HEADLINE_PHRASES.reduce((longest, phrase) =>
  phrase.length > longest.length ? phrase : longest,
);
const ACCESSIBLE_HEADLINE = `${STATIC_HEADLINE} ${ANIMATED_PREFIX} ${HEADLINE_PHRASES[0]}`;

/**
 * Two-line hero headline. The first line is static. The second line pairs a
 * static prefix with a typed phrase.
 *
 * Layout stabilization and visible alignment are intentionally separate:
 * an invisible sizer containing the longest phrase reserves the second line's
 * responsive height, while the visible line is absolutely overlaid and
 * centered on its own. The visible text therefore stays centered at every
 * character while the description and composer never move vertically.
 */
export function HeroHeadline() {
  const { text, animated } = useTypewriter(HEADLINE_PHRASES);

  return (
    <h1 id="landing-title" className="hero-headline">
      <span className="hero-headline__line" aria-hidden="true">
        {STATIC_HEADLINE}
      </span>
      <span className="hero-headline__line hero-headline__line--animated" aria-hidden="true">
        <span className="hero-headline__sizer" aria-hidden="true">
          {ANIMATED_PREFIX} {SIZER_PHRASE}
        </span>
        <span className="hero-headline__visible">
          <span className="hero-headline__visible-inner">
            {ANIMATED_PREFIX} <span className="hero-headline__phrase">{text}</span>
            {animated ? <span className="hero-headline__caret" /> : null}
          </span>
        </span>
      </span>
      <span className="visually-hidden">{ACCESSIBLE_HEADLINE}</span>
    </h1>
  );
}

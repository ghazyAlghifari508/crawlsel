import { useEffect, useState, useSyncExternalStore } from "react";

export interface TypewriterState {
  /** Visible characters for the highlighted phrase. */
  text: string;
  /** False when reduced motion asks for a complete static headline. */
  animated: boolean;
}

const TYPEWRITER_CONFIG = {
  typingSpeed: 85,
  deletingSpeed: 45,
  holdDuration: 2200,
  nextPhraseDelay: 250,
} as const;

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(onChange: () => void): () => void {
  const query = window.matchMedia(REDUCED_MOTION_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function getReducedMotion(): boolean {
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

function getServerReducedMotion(): boolean {
  return false;
}

function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribeReducedMotion, getReducedMotion, getServerReducedMotion);
}

/**
 * Looping type/delete state machine for the hero phrase. One timeout exists at
 * a time and is cleared on every state change and unmount, so remounts and
 * StrictMode double effects never leave duplicate timers behind.
 */
export function useTypewriter(phrases: readonly string[]): TypewriterState {
  const reducedMotion = usePrefersReducedMotion();
  const [phraseIndex, setPhraseIndex] = useState(0);
  const [charIndex, setCharIndex] = useState(0);
  const [deleting, setDeleting] = useState(false);
  const phrase = phrases[phraseIndex] ?? "";

  useEffect(() => {
    if (reducedMotion || phrases.length === 0) {
      return;
    }

    let delay: number;
    if (deleting) {
      delay = charIndex > 0 ? TYPEWRITER_CONFIG.deletingSpeed : TYPEWRITER_CONFIG.nextPhraseDelay;
    } else {
      delay =
        charIndex < phrase.length ? TYPEWRITER_CONFIG.typingSpeed : TYPEWRITER_CONFIG.holdDuration;
    }

    const timer = window.setTimeout(() => {
      if (!deleting) {
        if (charIndex < phrase.length) {
          setCharIndex(charIndex + 1);
        } else {
          setDeleting(true);
        }
        return;
      }
      if (charIndex > 0) {
        setCharIndex(charIndex - 1);
        return;
      }
      setPhraseIndex((phraseIndex + 1) % phrases.length);
      setDeleting(false);
    }, delay);

    return () => window.clearTimeout(timer);
  }, [reducedMotion, phrases, phrase, phraseIndex, charIndex, deleting]);

  if (reducedMotion) {
    return { text: phrases[0] ?? "", animated: false };
  }

  return { text: phrase.slice(0, charIndex), animated: true };
}

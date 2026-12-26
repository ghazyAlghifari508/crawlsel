import { useEffect, useRef, useState } from "react";

/**
 * Whole-composer keyboard focus contour: pointer focus stays quiet, while a
 * keyboard-visible focus inside the composer reveals one neutral edge change.
 */
export function useComposerFocusContour() {
  const [keyboardFocus, setKeyboardFocus] = useState(false);
  const pointerFocusRef = useRef(false);

  useEffect(() => {
    function markPointer() {
      pointerFocusRef.current = true;
    }
    function markKeyboard(event: KeyboardEvent) {
      if (event.key === "Tab") {
        pointerFocusRef.current = false;
      }
    }
    document.addEventListener("pointerdown", markPointer, true);
    document.addEventListener("keydown", markKeyboard, true);
    return () => {
      document.removeEventListener("pointerdown", markPointer, true);
      document.removeEventListener("keydown", markKeyboard, true);
    };
  }, []);

  function onPointerDownCapture() {
    setKeyboardFocus(false);
  }

  function onFocusCapture() {
    setKeyboardFocus(!pointerFocusRef.current);
    pointerFocusRef.current = false;
  }

  function onBlurCapture() {
    setKeyboardFocus(false);
  }

  return {
    keyboardFocus,
    focusProps: { onPointerDownCapture, onFocusCapture, onBlurCapture },
  };
}

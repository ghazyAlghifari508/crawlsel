import type { ReactNode } from "react";
import { nextTabTarget } from "~/components/ui/tab-navigation";
import { useTabIndicator } from "~/components/ui/use-tab-indicator";

export interface ResultTabItem<T extends string> {
  value: T;
  label: ReactNode;
}

/**
 * One restrained horizontal tab list for every result surface: a single
 * measured underline, roving tabindex, and arrow/Home/End keyboard support.
 * Panels stay owned by the caller; each tab links to its panel through
 * `panelId`, and the matching panel uses the same id for `aria-labelledby`.
 */
export function ResultTabs<T extends string>({
  value,
  items,
  onChange,
  label,
  panelId,
}: {
  value: T;
  items: ReadonlyArray<ResultTabItem<T>>;
  onChange: (value: T) => void;
  label: string;
  panelId: (value: T) => string;
}) {
  const { tabsRef, indicator, animated } = useTabIndicator(value, "data-result-tab");

  function select(next: T, moveFocus: boolean) {
    onChange(next);
    if (!moveFocus) return;
    tabsRef.current?.querySelector<HTMLElement>(`[data-result-tab="${next}"]`)?.focus();
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    const next = nextTabTarget(
      event.key,
      items.map((item) => item.value),
      value,
    );
    if (!next) return;
    event.preventDefault();
    select(next, true);
  }

  return (
    <div ref={tabsRef} role="tablist" aria-label={label} className="result-tabs">
      <span
        aria-hidden="true"
        className="result-tabs__indicator"
        data-ready={indicator !== null}
        data-animate={animated}
        style={
          indicator
            ? { width: indicator.width, transform: `translate3d(${indicator.x}px, 0, 0)` }
            : undefined
        }
      />
      {items.map((item) => {
        const id = panelId(item.value);
        return (
          <button
            key={item.value}
            id={`${id}-tab`}
            type="button"
            role="tab"
            data-result-tab={item.value}
            aria-selected={value === item.value}
            aria-controls={id}
            tabIndex={value === item.value ? 0 : -1}
            className="result-tabs__tab"
            onClick={() => select(item.value, false)}
            onKeyDown={handleKeyDown}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}

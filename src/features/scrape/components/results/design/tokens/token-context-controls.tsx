import {
  DesktopIcon,
  DeviceMobileIcon,
  DeviceTabletIcon,
  MoonIcon,
  SunIcon,
} from "@phosphor-icons/react";
import { useId, useRef } from "react";
import { nextTabTarget } from "~/components/ui/tab-navigation";
import { copy } from "~/config/copy";
import type {
  DesignThemeKey,
  DesignThemeNotice,
  DesignViewportOption,
} from "~/features/scrape/utils/design/view-contexts";

const VIEWPORT_ICONS = {
  desktop: DesktopIcon,
  tablet: DeviceTabletIcon,
  mobile: DeviceMobileIcon,
} as const;

const THEME_ORDER: readonly DesignThemeKey[] = ["light", "dark"];

export interface TokenContextControlsProps {
  viewports: DesignViewportOption[];
  viewport: string | null;
  onViewportChange: (key: string) => void;
  themes: DesignThemeKey[];
  theme: DesignThemeKey | null;
  onThemeChange: (theme: DesignThemeKey) => void;
  themeNotice?: DesignThemeNotice | null;
}

/**
 * Compact viewport/theme selector rendered only inside Design tokens when
 * multiple verified captures exist. Keeps single-capture views clutter-free.
 */
export function TokenContextControls({
  viewports,
  viewport,
  onViewportChange,
  themes,
  theme,
  onThemeChange,
  themeNotice,
}: TokenContextControlsProps) {
  const idPrefix = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const lightRef = useRef<HTMLButtonElement>(null);
  const darkRef = useRef<HTMLButtonElement>(null);
  const hasThemeSwitcher = themes.includes("light") && themes.includes("dark");
  const activeTheme = hasThemeSwitcher ? (theme ?? "light") : null;
  const noticeToShow = themeNotice && !themeNotice.title.includes("evidence") ? themeNotice : null;

  if (viewports.length < 2 && !hasThemeSwitcher && !noticeToShow) return null;

  function onThemeKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, current: DesignThemeKey) {
    const next = nextTabTarget(event.key, THEME_ORDER, current);
    if (!next) return;
    event.preventDefault();
    onThemeChange(next);
    if (next === "light") lightRef.current?.focus();
    else darkRef.current?.focus();
  }

  return (
    <div className="token-context">
      {viewports.length > 1 || hasThemeSwitcher ? (
        <div className="token-context__controls">
          {viewports.length > 1 ? (
            <div
              role="radiogroup"
              aria-label={copy.designResult.viewportLabel}
              className="token-context__group"
            >
              {viewports.map((option) => {
                const Icon =
                  VIEWPORT_ICONS[option.key as keyof typeof VIEWPORT_ICONS] ?? DesktopIcon;
                const selected = viewport === option.key;
                return (
                  <label
                    key={option.key}
                    title={`${option.label} ${option.detail}`}
                    className={`token-context__option${selected ? " token-context__option--selected" : ""}`}
                  >
                    <input
                      type="radio"
                      name={`${idPrefix}-viewport`}
                      value={option.key}
                      checked={selected}
                      onChange={() => onViewportChange(option.key)}
                      aria-label={option.label}
                      className="visually-hidden"
                    />
                    <Icon size={14} weight="regular" aria-hidden="true" />
                    <span>{option.label}</span>
                  </label>
                );
              })}
            </div>
          ) : null}
          {hasThemeSwitcher ? (
            <div
              role="tablist"
              aria-label={copy.designResult.themeLabel}
              className="token-context__group"
            >
              {THEME_ORDER.map((tab) => {
                const selected = activeTheme === tab;
                const Icon = tab === "light" ? SunIcon : MoonIcon;
                const label =
                  tab === "light" ? copy.designResult.lightTheme : copy.designResult.darkTheme;
                return (
                  <button
                    key={tab}
                    ref={tab === "light" ? lightRef : darkRef}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => onThemeChange(tab)}
                    onKeyDown={(event) => onThemeKeyDown(event, tab)}
                    className={`token-context__option${selected ? " token-context__option--selected" : ""}`}
                  >
                    <Icon size={14} weight="regular" aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : null}
      {noticeToShow ? (
        <p className="token-context__notice" role="status">
          {noticeToShow.title} {noticeToShow.detail}
        </p>
      ) : null}
    </div>
  );
}

import {
  DesktopIcon,
  DeviceMobileIcon,
  DeviceTabletIcon,
  MoonIcon,
  SunIcon,
} from "@phosphor-icons/react";
import { useRef } from "react";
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

export interface DesignMdViewControlsProps {
  viewports: DesignViewportOption[];
  viewport: string | null;
  onViewportChange?: (key: string) => void;
  themes: DesignThemeKey[];
  theme: DesignThemeKey | null;
  onThemeChange?: (theme: DesignThemeKey) => void;
  controls: string;
  idPrefix: string;
}

export function DesignMdViewControls({
  viewports,
  viewport,
  onViewportChange,
  themes,
  theme,
  onThemeChange,
  controls,
  idPrefix,
}: DesignMdViewControlsProps) {
  const lightTabRef = useRef<HTMLButtonElement>(null);
  const darkTabRef = useRef<HTMLButtonElement>(null);
  const hasThemeSwitcher = themes.includes("light") && themes.includes("dark");
  const activeTheme = hasThemeSwitcher ? (theme ?? "light") : null;
  if (viewports.length < 2 && !hasThemeSwitcher) return null;

  function themeTab(tab: DesignThemeKey, label: string) {
    const selected = activeTheme === tab;
    const otherRef = tab === "light" ? darkTabRef : lightTabRef;
    return (
      <button
        key={tab}
        ref={tab === "light" ? lightTabRef : darkTabRef}
        id={`${idPrefix}-${tab}-tab`}
        type="button"
        role="tab"
        aria-selected={selected}
        aria-controls={controls}
        tabIndex={selected ? 0 : -1}
        onKeyDown={(event) => {
          if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
            event.preventDefault();
            const next = tab === "light" ? "dark" : "light";
            onThemeChange?.(next);
            otherRef.current?.focus();
          }
        }}
        onClick={() => onThemeChange?.(tab)}
        className={`design-view-control${selected ? " design-view-control--selected" : ""}`}
      >
        {tab === "light" ? (
          <SunIcon size={15} weight="regular" aria-hidden="true" />
        ) : (
          <MoonIcon size={15} weight="regular" aria-hidden="true" />
        )}
        <span>{label}</span>
      </button>
    );
  }

  return (
    <div className="design-view-controls">
      {viewports.length > 1 ? (
        <div
          role="radiogroup"
          aria-label={copy.designResult.viewportLabel}
          className="design-view-controls__group"
        >
          {viewports.map((option) => {
            const Icon = VIEWPORT_ICONS[option.key as keyof typeof VIEWPORT_ICONS] ?? DesktopIcon;
            const selected = viewport === option.key;
            return (
              <label
                key={option.key}
                title={`${option.label} ${option.detail}`}
                className={`design-view-control${selected ? " design-view-control--selected" : ""}`}
              >
                <input
                  type="radio"
                  name={`${idPrefix}-viewport`}
                  value={option.key}
                  checked={selected}
                  onChange={() => onViewportChange?.(option.key)}
                  aria-label={option.label}
                  className="visually-hidden"
                />
                <Icon size={15} weight="regular" aria-hidden="true" />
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
          className="design-view-controls__group"
        >
          {themeTab("light", copy.designResult.lightTheme)}
          {themeTab("dark", copy.designResult.darkTheme)}
        </div>
      ) : null}
    </div>
  );
}

export function DesignMdThemeNotice({ notice }: { notice?: DesignThemeNotice | null }) {
  if (!notice) return null;
  return (
    <div className="design-theme-notice" role="status">
      <p className="design-theme-notice__title">{notice.title}</p>
      <p className="design-theme-notice__detail">{notice.detail}</p>
    </div>
  );
}

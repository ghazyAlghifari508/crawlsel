import { ListIcon } from "@phosphor-icons/react";
import type { RefObject } from "react";
import { copy } from "~/config/copy";

export interface AppHeaderProps {
  title: string;
  mobileOpen: boolean;
  onOpenMobile: () => void;
  menuButtonRef: RefObject<HTMLButtonElement | null>;
}

/** Compact contextual header for the authenticated application content area. */
export function AppHeader({ title, mobileOpen, onOpenMobile, menuButtonRef }: AppHeaderProps) {
  return (
    <header className="app-header">
      <button
        ref={menuButtonRef}
        type="button"
        className="app-header__menu"
        aria-label={copy.shell.openNavigation}
        aria-expanded={mobileOpen}
        aria-controls="app-sidebar"
        onClick={onOpenMobile}
      >
        <ListIcon size={18} weight="bold" aria-hidden="true" />
      </button>
      <p className="app-header__title">{title}</p>
    </header>
  );
}

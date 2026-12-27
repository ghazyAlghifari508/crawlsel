import { SidebarTrigger } from "~/components/ui/knowns/blocks/sidebar/sidebar";
import { copy } from "~/config/copy";

/** Compact workspace topbar. Page titles stay in each page's own heading. */
export function AppHeader() {
  return (
    <header className="app-header">
      <SidebarTrigger
        className="app-header__trigger"
        label={copy.shell.openNavigation}
        labels={{ collapse: copy.shell.collapseSidebar, expand: copy.shell.expandSidebar }}
      />
    </header>
  );
}

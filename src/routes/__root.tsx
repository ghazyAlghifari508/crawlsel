import "@fontsource-variable/inter/wght.css";
import "@fontsource-variable/jetbrains-mono/wght.css";
import "@fontsource/uncut-sans/500.css";
import "@fontsource/uncut-sans/600.css";
import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { WORKSPACE_SIDEBAR_STORAGE_KEY } from "~/components/shell/app-shell-context";
import { NotFoundView } from "~/components/shell/not-found-view";
import { sidebarBootScript } from "~/components/ui/knowns/blocks/sidebar/sidebar";
import { SkipLink } from "~/components/ui/skip-link";
import { publicConfig } from "~/config/public";
import { ADMIN_SIDEBAR_STORAGE_KEY } from "~/features/admin/components/admin-shell-context";
import { getAuthSession } from "~/features/auth/session-fn";
import type { SessionIdentity } from "~/features/auth/types";
import appCss from "~/styles/globals.css?url";

export const Route = createRootRoute({
  beforeLoad: async (): Promise<{ session: SessionIdentity | null }> => ({
    session: await getAuthSession(),
  }),
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "theme-color", content: "#0d0d0d" },
      { title: publicConfig.appName },
      { name: "description", content: publicConfig.productDescription },
    ],
    links: [
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
      { rel: "stylesheet", href: appCss },
    ],
  }),
  component: RootComponent,
  notFoundComponent: NotFoundView,
});

function RootComponent() {
  return (
    <RootLayout>
      <Outlet />
    </RootLayout>
  );
}

function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <script>
          {sidebarBootScript([WORKSPACE_SIDEBAR_STORAGE_KEY, ADMIN_SIDEBAR_STORAGE_KEY])}
        </script>
        <HeadContent />
      </head>
      <body>
        <SkipLink />
        {children}
        <Scripts />
      </body>
    </html>
  );
}

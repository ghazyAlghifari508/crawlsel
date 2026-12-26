import "@fontsource-variable/inter/wght.css";
import "@fontsource-variable/jetbrains-mono/wght.css";
import "@fontsource/uncut-sans/500.css";
import "@fontsource/uncut-sans/600.css";
import {
  createRootRoute,
  HeadContent,
  Link,
  Outlet,
  Scripts,
  useRouterState,
} from "@tanstack/react-router";
import type { ReactNode } from "react";
import { SiteHeader } from "~/components/shell/site-header";
import { PageContainer } from "~/components/ui/page-container";
import { SkipLink } from "~/components/ui/skip-link";
import { copy } from "~/config/copy";
import { publicConfig } from "~/config/public";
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
  notFoundComponent: NotFound,
});

function RootComponent() {
  const { session } = Route.useRouteContext();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const notFound = useRouterState({
    select: (state) => state.matches.some((match) => match.status === "notFound"),
  });
  // Authentication and not-found routes own a complete standalone document
  // frame; the public site header only belongs to the marketing routes.
  const standalone = pathname === "/sign-in" || notFound;
  return (
    <RootLayout session={session} standalone={standalone}>
      <Outlet />
    </RootLayout>
  );
}

function RootLayout({
  session,
  standalone,
  children,
}: {
  session: SessionIdentity | null;
  standalone: boolean;
  children: ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        <SkipLink />
        {standalone ? null : <SiteHeader session={session} />}
        {standalone ? (
          children
        ) : (
          <main id="main-content" tabIndex={-1}>
            {children}
          </main>
        )}
        <Scripts />
      </body>
    </html>
  );
}

function NotFound() {
  return (
    <PageContainer>
      <section className="not-found">
        <p className="eyebrow">404</p>
        <h1 className="type-heading-lg">Page not found</h1>
        <p className="type-body">The page you requested does not exist.</p>
        <Link to="/" className="button-primary">
          {copy.navigation.home}
        </Link>
      </section>
    </PageContainer>
  );
}

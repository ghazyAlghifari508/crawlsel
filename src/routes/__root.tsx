import "@fontsource/geist/400.css";
import "@fontsource/geist/500.css";
import "@fontsource/geist/600.css";
import "@fontsource/fraunces/500-italic.css";
import "@fontsource/fraunces/600-italic.css";
import { createRootRoute, HeadContent, Link, Outlet, Scripts } from "@tanstack/react-router";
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
      { title: publicConfig.appName },
      { name: "description", content: publicConfig.productDescription },
    ],
    links: [{ rel: "stylesheet", href: appCss }],
  }),
  component: RootComponent,
  notFoundComponent: NotFound,
});

function RootComponent() {
  const { session } = Route.useRouteContext();
  return (
    <RootLayout session={session}>
      <Outlet />
    </RootLayout>
  );
}

function RootLayout({
  session,
  children,
}: {
  session: SessionIdentity | null;
  children: ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        <SkipLink />
        <SiteHeader session={session} />
        <main id="main-content" tabIndex={-1}>
          {children}
        </main>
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

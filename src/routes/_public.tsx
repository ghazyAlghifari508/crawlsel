import { createFileRoute, Outlet, useMatch } from "@tanstack/react-router";
import { SiteHeader } from "~/components/shell/site-header";

export const Route = createFileRoute("/_public")({
  component: PublicLayout,
});

function PublicLayout() {
  const { session } = Route.useRouteContext();
  const detail = useMatch({ from: "/_public/templates/$slug", shouldThrow: false });
  return (
    <>
      {detail?.loaderData?.detail.type !== "html" && <SiteHeader session={session} />}
      <main id="main-content" tabIndex={-1}>
        <Outlet />
      </main>
    </>
  );
}

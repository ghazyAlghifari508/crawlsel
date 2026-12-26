import { createFileRoute, Outlet } from "@tanstack/react-router";
import { SiteHeader } from "~/components/shell/site-header";

export const Route = createFileRoute("/_public")({
  component: PublicLayout,
});

function PublicLayout() {
  const { session } = Route.useRouteContext();
  return (
    <>
      <SiteHeader session={session} />
      <main id="main-content" tabIndex={-1}>
        <Outlet />
      </main>
    </>
  );
}

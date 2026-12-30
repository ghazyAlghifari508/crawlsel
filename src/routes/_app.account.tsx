import { createFileRoute, redirect } from "@tanstack/react-router";
import { billingOrderSearch } from "~/features/billing/pagination";

export const Route = createFileRoute("/_app/account")({
  validateSearch: billingOrderSearch,
  beforeLoad: ({ search, location }) => {
    if (search.order || location.hash === "billing") {
      throw redirect({ to: "/billing", search, replace: true });
    }
    throw redirect({ to: "/settings", replace: true });
  },
});

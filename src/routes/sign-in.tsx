import { createFileRoute, redirect, useLocation } from "@tanstack/react-router";
import { copy } from "~/config/copy";
import { mapAuthErrorMessage } from "~/features/auth/client";
import { SignInView } from "~/features/auth/components/sign-in-view";
import {
  buildSignInSearch,
  resolvePostAuthDestination,
  sanitizeNextPath,
} from "~/features/auth/guards";
import { getAuthProviderStatus } from "~/features/auth/session-fn";

interface SignInSearch {
  next?: string;
  error?: string;
}

export const Route = createFileRoute("/sign-in")({
  preload: false,
  validateSearch: (search: Record<string, unknown>): SignInSearch => {
    const rawNext = typeof search.next === "string" ? search.next : undefined;
    const { next } = buildSignInSearch(rawNext);
    const rawError = typeof search.error === "string" ? search.error.trim() : "";
    const error = rawError.length > 0 && rawError.length <= 64 ? rawError : undefined;
    return {
      ...(next ? { next } : {}),
      ...(error ? { error } : {}),
    };
  },
  beforeLoad: ({ context, search }) => {
    if (context.session) {
      throw redirect({ href: resolvePostAuthDestination(search.next) });
    }
  },
  loader: async () => getAuthProviderStatus(),
  head: () => ({
    meta: [
      { title: copy.auth.signIn.metaTitle },
      { name: "description", content: copy.auth.signIn.metaDescription },
    ],
  }),
  component: SignInPage,
});

function SignInPage() {
  const { googleEnabled } = Route.useLoaderData();
  const { next, error } = Route.useSearch();
  const location = useLocation();
  const legacyBilling = next === "/account" && location.hash === "billing";
  const sanitizedNext = legacyBilling ? "/billing" : next ? sanitizeNextPath(next) : undefined;
  const destination = resolvePostAuthDestination(sanitizedNext);
  const errorCallbackURL =
    sanitizedNext && sanitizedNext !== "/"
      ? `/sign-in?next=${encodeURIComponent(sanitizedNext)}`
      : "/sign-in";

  return (
    <SignInView
      googleEnabled={googleEnabled}
      destination={destination}
      errorCallbackURL={errorCallbackURL}
      initialError={error ? mapAuthErrorMessage(error) : null}
    />
  );
}

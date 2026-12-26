import { useLocation, useNavigate, useRouter } from "@tanstack/react-router";
import { type AuthActionResult, signOutAccount } from "../client";

/**
 * Shared sign-out completion: delegates Better Auth sign-out, clears router
 * cache, and leaves /account or detail pages for the public home route.
 */
export function useSignOutAction(onSignOut?: () => Promise<AuthActionResult>) {
  const location = useLocation();
  const navigate = useNavigate();
  const router = useRouter();

  return async function signOut(): Promise<AuthActionResult> {
    const result = onSignOut ? await onSignOut() : await signOutAccount();
    if (!result.ok) {
      return result;
    }
    router.clearCache();
    await router.invalidate();
    if (location.pathname !== "/" && location.pathname !== "/scrape") {
      await navigate({ to: "/" });
    }
    return result;
  };
}

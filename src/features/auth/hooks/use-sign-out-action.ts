import { useLocation, useNavigate, useRouter } from "@tanstack/react-router";
import { type AuthActionResult, signOutAccount } from "../client";

/**
 * Shared sign-out completion: delegates Better Auth sign-out, clears router
 * caches, replaces the current protected entry with the public landing route,
 * and invalidates route state so Back navigation cannot restore private data.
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
    if (location.pathname !== "/") {
      await navigate({ to: "/", replace: true });
    }
    await router.invalidate();
    return result;
  };
}

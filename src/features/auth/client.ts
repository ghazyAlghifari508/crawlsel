import { createAuthClient } from "better-auth/react";
import { copy } from "~/config/copy";

const authClient = createAuthClient();

export interface AuthActionResult {
  ok: boolean;
  redirecting?: boolean;
  error?: string;
}

function readAuthClientError(result: unknown): { code?: string; status?: number } | null {
  if (typeof result !== "object" || result === null || !("error" in result)) {
    return null;
  }
  const error = Reflect.get(result, "error");
  if (typeof error !== "object" || error === null) {
    return null;
  }
  const code = Reflect.get(error, "code");
  const status = Reflect.get(error, "status");
  return {
    ...(typeof code === "string" ? { code } : {}),
    ...(typeof status === "number" ? { status } : {}),
  };
}

function isRedirectResponse(result: unknown): boolean {
  if (typeof result !== "object" || result === null || !("data" in result)) {
    return false;
  }
  const data = Reflect.get(result, "data");
  return typeof data === "object" && data !== null && Reflect.get(data, "redirect") === true;
}

export function mapAuthErrorMessage(code: string | undefined): string {
  switch (code) {
    case "PROVIDER_NOT_FOUND":
      return copy.auth.errors.providerUnavailable;
    case "access_denied":
      return copy.auth.errors.accessDenied;
    case "state_not_found":
    case "invalid_callback_request":
      return copy.auth.errors.expiredFlow;
    case "EMAIL_NOT_VERIFIED":
    case "email_not_found":
    case "unable_to_get_user_info":
      return copy.auth.errors.accountVerification;
    case "INVALID_CALLBACK_URL":
    case "INVALID_ERROR_CALLBACK_URL":
    case "INVALID_ORIGIN":
      return copy.auth.errors.invalidOrigin;
    default:
      return copy.auth.errors.genericSignIn;
  }
}

export async function signInWithGoogle(options: {
  callbackURL: string;
  errorCallbackURL: string;
}): Promise<AuthActionResult> {
  try {
    const result = await authClient.signIn.social({
      provider: "google",
      callbackURL: options.callbackURL,
      errorCallbackURL: options.errorCallbackURL,
    });
    const clientError = readAuthClientError(result);
    if (clientError) {
      return { ok: false, error: mapAuthErrorMessage(clientError.code) };
    }
    return { ok: true, redirecting: isRedirectResponse(result) };
  } catch {
    return { ok: false, error: copy.auth.errors.genericSignIn };
  }
}

export async function signOutAccount(): Promise<AuthActionResult> {
  try {
    const result = await authClient.signOut();
    const clientError = readAuthClientError(result);
    if (clientError) {
      return { ok: false, error: copy.auth.errors.signOutFailed };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: copy.auth.errors.signOutFailed };
  }
}

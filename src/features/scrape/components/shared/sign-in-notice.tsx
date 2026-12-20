import { copy } from "~/config/copy";
import { Notice } from "./notice";

/**
 * Shown where a page needs a session. There is no sign-in route yet (account
 * pages belong to Phase 08), so this states the requirement honestly instead
 * of redirecting to a page that does not exist.
 */
export function SignInNotice() {
  return <Notice title={copy.workspace.form.signInRequired}>{copy.workspace.form.signIn}</Notice>;
}

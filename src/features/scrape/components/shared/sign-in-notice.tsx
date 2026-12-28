import { Link } from "@tanstack/react-router";
import { copy } from "~/config/copy";
import { buildSignInSearch } from "~/features/auth/guards";
import { Notice } from "./notice";

export interface SignInNoticeProps {
  nextPath?: string;
}

/** Recovery notice shown only when an authenticated request fails with 401. */
export function SignInNotice({ nextPath }: SignInNoticeProps) {
  const title = copy.auth.notice.expiredTitle;
  const signInSearch = buildSignInSearch(nextPath);

  return (
    <section className="sign-in-notice" aria-label={title}>
      <Notice tone="error" title={title}>
        {copy.auth.notice.expiredBody}
      </Notice>
      <div className="sign-in-notice__actions">
        <Link to="/sign-in" search={signInSearch} className="button-primary">
          {copy.navigation.signIn}
        </Link>
      </div>
    </section>
  );
}

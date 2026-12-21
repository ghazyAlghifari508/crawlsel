import { ArrowLeftIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { copy } from "~/config/copy";
import { buildSignInSearch } from "~/features/auth/guards";
import { Notice } from "./notice";

export interface SignInNoticeProps {
  nextPath?: string;
  reason?: "required" | "expired";
  showWorkspaceLink?: boolean;
}

export function SignInNotice({
  nextPath,
  reason = "required",
  showWorkspaceLink = true,
}: SignInNoticeProps) {
  const title =
    reason === "expired" ? copy.auth.notice.expiredTitle : copy.workspace.form.signInRequired;
  const body = reason === "expired" ? copy.auth.notice.expiredBody : copy.auth.notice.signInBody;
  const signInSearch = buildSignInSearch(nextPath);

  return (
    <section className="sign-in-notice" aria-label={title}>
      <Notice tone={reason === "expired" ? "error" : "info"} title={title}>
        {body}
      </Notice>
      <div className="sign-in-notice__actions">
        <Link to="/sign-in" search={signInSearch} className="button-primary">
          {copy.workspace.form.signIn}
        </Link>
        {showWorkspaceLink ? (
          <Link to="/scrape" className="button-secondary">
            <ArrowLeftIcon size={16} weight="bold" aria-hidden="true" />
            {copy.auth.signIn.backToWorkspace}
          </Link>
        ) : null}
      </div>
    </section>
  );
}

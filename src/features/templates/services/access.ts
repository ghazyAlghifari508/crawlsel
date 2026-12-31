import type { ServerEnv } from "~/config/env.server";
import type { Database } from "~/db/index.server";
import { isAdminIdentity } from "~/features/admin/auth.server";
import type { SessionIdentity } from "~/features/auth/types";
import { templateNotFound } from "~/features/templates/services/errors";
import type { TemplateStatus } from "~/features/templates/types/template";
import { AuthenticationError, ForbiddenError } from "~/lib/errors";

/**
 * The only place that decides who may do what with a template. A future plan
 * requirement belongs in the `open` rule below, not in routes or services.
 */

export type TemplateViewer =
  | { kind: "guest" }
  | { kind: "member"; userId: string }
  | { kind: "admin"; userId: string; email: string };

/**
 * `browse` lists in the public catalog, `media` shows thumbnail and favicon,
 * `open` covers detail, source, preview, copy and download, `manage` covers
 * every write.
 */
export type TemplateAction = "browse" | "media" | "open" | "manage";

export type AccessDecision = "allow" | "sign-in" | "forbidden" | "hidden";

interface TemplateVisibility {
  status: TemplateStatus;
  deletedAt: Date | null;
}

export function decideTemplateAccess(
  viewer: TemplateViewer,
  action: TemplateAction,
  template: TemplateVisibility | null,
): AccessDecision {
  // Guests are answered before the template is consulted, so a refusal can never
  // reveal whether a draft exists.
  if (viewer.kind === "guest" && (action === "open" || action === "manage")) return "sign-in";
  if (viewer.kind === "member" && action === "manage") return "forbidden";
  if (!template || template.deletedAt) return "hidden";
  if (action === "manage" || template.status === "published") return "allow";
  return viewer.kind === "admin" && action !== "browse" ? "allow" : "hidden";
}

const adminRequired = () => new ForbiddenError("Administrator access is required for this area.");

export function assertTemplateAccess<T extends TemplateVisibility>(
  viewer: TemplateViewer,
  action: TemplateAction,
  template: T | null,
): asserts template is T {
  const decision = decideTemplateAccess(viewer, action, template);
  if (decision === "sign-in") throw new AuthenticationError();
  if (decision === "forbidden") throw adminRequired();
  if (decision === "hidden") throw templateNotFound();
}

/** Guards operations that are not about one existing template, such as create. */
export function requireTemplateAdmin(
  viewer: TemplateViewer,
): Extract<TemplateViewer, { kind: "admin" }> {
  if (viewer.kind === "admin") return viewer;
  if (viewer.kind === "guest") throw new AuthenticationError();
  throw adminRequired();
}

/** Turns a verified session into a viewer; admin status comes from stored identity. */
export async function resolveTemplateViewer(
  db: Database,
  session: SessionIdentity | null,
  env: Pick<ServerEnv, "ADMIN_EMAILS">,
): Promise<TemplateViewer> {
  if (!session) return { kind: "guest" };
  return (await isAdminIdentity(db, session.id, env))
    ? { kind: "admin", userId: session.id, email: session.email }
    : { kind: "member", userId: session.id };
}

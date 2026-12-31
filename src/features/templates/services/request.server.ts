import { getServerEnv } from "~/config/env.server";
import { getDb } from "~/db/index.server";
import { getRequestSession } from "~/features/auth/request.server";
import { resolveTemplateViewer } from "~/features/templates/services/access";
import type { TemplateAdminHttpDeps } from "~/features/templates/services/admin-http";
import { PUBLICATION_VALIDATORS } from "~/features/templates/services/publication";
import { createArtifactStore, resolveArtifactStoreConfig } from "~/lib/storage/create-store";

/** Production dependencies of the template endpoints for the current request. */
export function templateRequestDeps(): TemplateAdminHttpDeps {
  const env = getServerEnv();
  const db = getDb();
  return {
    db,
    store: createArtifactStore(resolveArtifactStoreConfig(env)),
    validators: PUBLICATION_VALIDATORS,
    resolveViewer: async () => resolveTemplateViewer(db, await getRequestSession(), env),
  };
}

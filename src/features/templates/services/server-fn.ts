import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerEnv } from "~/config/env.server";
import { getDb } from "~/db/index.server";
import { getRequestSession } from "~/features/auth/request.server";
import { resolveTemplateViewer } from "~/features/templates/services/access";
import { listCatalog } from "~/features/templates/services/catalog";
import { getTemplateDetail } from "~/features/templates/services/detail";
import { TemplateError } from "~/features/templates/services/errors";
import type { CatalogPage } from "~/features/templates/types/catalog";
import { parseCatalogQueryObject } from "~/features/templates/types/catalog";
import type { TemplateDetail } from "~/features/templates/types/detail";
import { AuthenticationError } from "~/lib/errors";
import { createArtifactStore, resolveArtifactStoreConfig } from "~/lib/storage/create-store";

/** Published catalog page. Guests get the same explicit public projection. */
export const loadTemplateCatalog = createServerFn({ method: "GET" })
  .validator((raw: unknown) => parseCatalogQueryObject(raw))
  .handler(async ({ data }): Promise<CatalogPage> => listCatalog(getDb(), data));

/**
 * Authenticated detail payload for the TPL-04 detail route. Authorization is
 * resolved on the server before any source, presentation or media is returned;
 * failures map to expected outcomes so the route can redirect or 404 cleanly.
 */
export type TemplateDetailLoad =
  { kind: "ready"; detail: TemplateDetail } | { kind: "missing" } | { kind: "unauthenticated" };

const detailInputSchema = z.strictObject({ slug: z.string().min(1).max(200) });

export const loadTemplateDetail = createServerFn({ method: "GET" })
  .validator((raw: unknown) => detailInputSchema.parse(raw))
  .handler(async ({ data }): Promise<TemplateDetailLoad> => {
    try {
      const env = getServerEnv();
      const db = getDb();
      const viewer = await resolveTemplateViewer(db, await getRequestSession(), env);
      if (viewer.kind === "guest") return { kind: "unauthenticated" };
      const detail = await getTemplateDetail(
        { db, store: createArtifactStore(resolveArtifactStoreConfig(env)) },
        viewer,
        data.slug,
      );
      return { kind: "ready", detail };
    } catch (error) {
      if (error instanceof AuthenticationError) return { kind: "unauthenticated" };
      if (error instanceof TemplateError && error.code === "NOT_FOUND") return { kind: "missing" };
      throw error;
    }
  });

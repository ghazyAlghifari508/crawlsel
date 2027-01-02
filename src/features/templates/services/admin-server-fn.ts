import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerEnv } from "~/config/env.server";
import { getDb } from "~/db/index.server";
import { adminOnly } from "~/features/admin/services/admin-guard";
import { getRequestSession } from "~/features/auth/request.server";
import { resolveTemplateViewer } from "~/features/templates/services/access";
import { listTemplatesForAdmin } from "~/features/templates/services/admin";
import {
  type AdminDesignReviewWorkspaceData,
  type AdminTemplateEditorData,
  getAdminDesignReviewWorkspace,
  getAdminTemplatePreviewDetail,
  getTemplateForAdmin,
} from "~/features/templates/services/admin-workspace";
import {
  getTemplateCreationIntentDetail,
  listActiveTemplateCreationIntents,
} from "~/features/templates/services/creation-queries";
import { TemplateError } from "~/features/templates/services/errors";
import { PUBLICATION_VALIDATORS } from "~/features/templates/services/publication";
import {
  type AdminTemplate,
  type AdminTemplatePage,
  adminListQuerySchema,
} from "~/features/templates/types/admin";
import type {
  TemplateCreationIntentDetail,
  TemplateCreationIntentSummary,
} from "~/features/templates/types/creation";
import type { TemplateDetail } from "~/features/templates/types/detail";
import { createArtifactStore, resolveArtifactStoreConfig } from "~/lib/storage/create-store";

const templateIdSchema = z.string().trim().min(1).max(128);

async function buildDeps() {
  const env = getServerEnv();
  const db = getDb();
  const viewer = await resolveTemplateViewer(db, await getRequestSession(), env);
  return {
    viewer,
    deps: {
      db,
      store: createArtifactStore(resolveArtifactStoreConfig(env)),
      validators: PUBLICATION_VALIDATORS,
    },
  };
}

export const loadAdminTemplates = createServerFn({ method: "GET" })
  .middleware([adminOnly])
  .validator((raw: unknown) => adminListQuerySchema.parse(raw))
  .handler(async ({ data }): Promise<AdminTemplatePage> => {
    const { deps, viewer } = await buildDeps();
    return listTemplatesForAdmin(deps.db, viewer, data);
  });

export const loadAdminTemplateEditor = createServerFn({ method: "GET" })
  .middleware([adminOnly])
  .validator((raw: unknown) => templateIdSchema.parse(raw))
  .handler(async ({ data }): Promise<AdminTemplateEditorData | null> => {
    const { deps, viewer } = await buildDeps();
    try {
      return await getTemplateForAdmin(deps, viewer, data);
    } catch (error) {
      if (error instanceof TemplateError && error.code === "NOT_FOUND") return null;
      throw error;
    }
  });

export const loadAdminDesignReviewWorkspace = createServerFn({ method: "GET" })
  .middleware([adminOnly])
  .validator((raw: unknown) => templateIdSchema.parse(raw))
  .handler(async ({ data }): Promise<AdminDesignReviewWorkspaceData | null> => {
    const { deps, viewer } = await buildDeps();
    try {
      return await getAdminDesignReviewWorkspace(deps, viewer, data);
    } catch (error) {
      if (
        error instanceof TemplateError &&
        (error.code === "NOT_FOUND" || error.code === "INVALID_REQUEST")
      ) {
        return null;
      }
      throw error;
    }
  });

export const loadAdminTemplatePreview = createServerFn({ method: "GET" })
  .middleware([adminOnly])
  .validator((raw: unknown) => templateIdSchema.parse(raw))
  .handler(
    async ({ data }): Promise<{ template: AdminTemplate; detail: TemplateDetail } | null> => {
      const { deps, viewer } = await buildDeps();
      try {
        return await getAdminTemplatePreviewDetail(deps, viewer, data);
      } catch (error) {
        if (error instanceof TemplateError && error.code === "NOT_FOUND") return null;
        throw error;
      }
    },
  );

export const loadAdminActiveTemplateCreations = createServerFn({ method: "GET" })
  .middleware([adminOnly])
  .handler(async (): Promise<TemplateCreationIntentSummary[]> => {
    const { deps, viewer } = await buildDeps();
    return listActiveTemplateCreationIntents(deps.db, viewer);
  });

export const loadAdminTemplateCreationIntent = createServerFn({ method: "GET" })
  .middleware([adminOnly])
  .validator((raw: unknown) => templateIdSchema.parse(raw))
  .handler(async ({ data }): Promise<TemplateCreationIntentDetail | null> => {
    const { deps, viewer } = await buildDeps();
    try {
      return await getTemplateCreationIntentDetail(deps.db, viewer, data);
    } catch (error) {
      if (error instanceof TemplateError && error.code === "NOT_FOUND") return null;
      throw error;
    }
  });

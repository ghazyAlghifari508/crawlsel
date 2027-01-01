import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerEnv } from "~/config/env.server";
import { getDb } from "~/db/index.server";
import { getRequestSession } from "~/features/auth/request.server";
import { resolveTemplateViewer } from "~/features/templates/services/access";
import { listCatalog } from "~/features/templates/services/catalog";
import { getTemplateEntry, type TemplateEntry } from "~/features/templates/services/entry";
import { TemplateError } from "~/features/templates/services/errors";
import { type CatalogPage, parseCatalogQueryObject } from "~/features/templates/types/catalog";
import { AuthenticationError } from "~/lib/errors";

/** Published catalog page. Guests get the same explicit public projection. */
export const loadTemplateCatalog = createServerFn({ method: "GET" })
  .validator((raw: unknown) => parseCatalogQueryObject(raw))
  .handler(async ({ data }): Promise<CatalogPage> => listCatalog(getDb(), data));

/**
 * Expected outcomes travel as values: a server-function error loses its class
 * across the wire, so the browser could not tell "not found" from "signed out".
 */
export type TemplateEntryLoad =
  { kind: "ready"; entry: TemplateEntry } | { kind: "missing" } | { kind: "unauthenticated" };

const entryInputSchema = z.strictObject({ slug: z.string().min(1).max(200) });

export const loadTemplateEntry = createServerFn({ method: "GET" })
  .validator((raw: unknown) => entryInputSchema.parse(raw))
  .handler(async ({ data }): Promise<TemplateEntryLoad> => {
    try {
      const db = getDb();
      const viewer = await resolveTemplateViewer(db, await getRequestSession(), getServerEnv());
      if (viewer.kind === "guest") return { kind: "unauthenticated" };
      return { kind: "ready", entry: await getTemplateEntry(db, viewer, data.slug) };
    } catch (error) {
      if (error instanceof AuthenticationError) return { kind: "unauthenticated" };
      if (error instanceof TemplateError && error.code === "NOT_FOUND") return { kind: "missing" };
      throw error;
    }
  });

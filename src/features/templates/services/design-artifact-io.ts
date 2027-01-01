import { and, eq } from "drizzle-orm";
import { templateArtifacts } from "~/db/schema";
import { type DesignLanguage, designLanguageSchema } from "~/features/scrape/types/design-language";
import {
  readTemplateArtifact,
  type TemplateStorageDeps,
} from "~/features/templates/services/artifacts";
import { TemplateError } from "~/features/templates/services/errors";
import { listActiveArtifacts, lockTemplate } from "~/features/templates/services/records";
import {
  type TemplateDesignData,
  type TemplateDesignDataV2,
  templateDesignDataSchema,
} from "~/features/templates/types/design-data";
import { adaptCanonicalDesignLanguage } from "./design-canonical-adapter";
import { parseTemplateDesignMarkdown } from "./design-parser/parse-design-md";
import { MarkdownInputError } from "./design-parser/validate-input";

const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

export interface DerivedDesignSourceInput {
  body: Uint8Array;
  contentType: string;
  origin?: "authored" | "parsed" | "extraction";
  canonicalLanguage?: DesignLanguage;
  sourceUrl?: string;
  capturedAt?: string;
}

export function mapMarkdownInputError(error: unknown): never {
  if (error instanceof MarkdownInputError) {
    throw new TemplateError(
      error.code === "DOCUMENT_TOO_LARGE" ? "ARTIFACT_TOO_LARGE" : "ARTIFACT_INVALID",
      error.message,
      [],
      { cause: error },
    );
  }
  throw error;
}

export async function readActiveDesignData(
  deps: TemplateStorageDeps,
  templateId: string,
): Promise<{
  row: Awaited<ReturnType<typeof listActiveArtifacts>>[number];
  data: TemplateDesignData;
} | null> {
  const artifacts = await listActiveArtifacts(deps.db, [templateId]);
  const dataRow = artifacts.find((item) => item.kind === "design_data");
  if (!dataRow) return null;
  try {
    const raw = JSON.parse(decoder.decode(await readTemplateArtifact(deps.store, dataRow)));
    const parsed = templateDesignDataSchema.safeParse(raw);
    return parsed.success ? { row: dataRow, data: parsed.data } : null;
  } catch {
    return null;
  }
}

export function buildDerivedDesignData(input: DerivedDesignSourceInput): TemplateDesignDataV2 {
  if (input.canonicalLanguage !== undefined) {
    const validLang = designLanguageSchema.safeParse(input.canonicalLanguage);
    if (!validLang.success) {
      throw new TemplateError(
        "ARTIFACT_INVALID",
        "The supplied canonical design language is invalid.",
      );
    }
    return adaptCanonicalDesignLanguage({
      language: validLang.data,
      sourceBytes: input.body,
      sourceUrl: input.sourceUrl,
      capturedAt: input.capturedAt,
    });
  }
  try {
    return parseTemplateDesignMarkdown(input.body, {
      contentType: input.contentType,
      origin: input.origin ?? "parsed",
    }).data;
  } catch (error) {
    mapMarkdownInputError(error);
  }
}

/**
 * Compensates when `design_data` fails after a new `design_md` was activated,
 * restoring the previous active source row so active artifacts stay consistent.
 */
export async function rollbackDesignMdActivation(
  deps: TemplateStorageDeps,
  templateId: string,
  newArtifactId: string,
  previousArtifactId: string | null,
): Promise<void> {
  await deps.db
    .transaction(async (tx) => {
      await lockTemplate(tx, templateId);
      await tx
        .update(templateArtifacts)
        .set({ status: "failed" })
        .where(
          and(eq(templateArtifacts.id, newArtifactId), eq(templateArtifacts.status, "active")),
        );
      if (previousArtifactId) {
        await tx
          .update(templateArtifacts)
          .set({ status: "active" })
          .where(
            and(
              eq(templateArtifacts.id, previousArtifactId),
              eq(templateArtifacts.status, "superseded"),
            ),
          );
      }
    })
    .catch(() => undefined);
}

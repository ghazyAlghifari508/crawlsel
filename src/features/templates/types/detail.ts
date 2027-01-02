import type { CatalogTemplate, CatalogThumbnail } from "~/features/templates/types/catalog";
import type { PublicTemplateDesignData } from "~/features/templates/types/design-data";
import type { TemplateDesignPresentation } from "~/features/templates/types/design-presentation";
import type {
  TemplateCategory,
  TemplateRedistribution,
  TemplateStatus,
} from "~/features/templates/types/template";

/**
 * Authenticated detail contract. It never carries storage keys or internal
 * review notes. HTML preview delivery uses an independently authorized endpoint.
 */

export interface TemplateFileLink {
  artifactId: string;
  fileName: string;
  contentType: string;
  byteLength: number;
  sha256: string;
  downloadUrl: string;
}

/** `content` is null above the inline limit; it is never truncated. */
interface TemplateSource extends TemplateFileLink {
  content: string | null;
}

interface TemplateAssetLink extends TemplateFileLink {
  path: string;
}

interface TemplateDetailBase {
  id: string;
  slug: string;
  status: TemplateStatus;
  name: string;
  shortDescription: string | null;
  description: string | null;
  category: TemplateCategory | null;
  tags: string[];
  originalUrl: string | null;
  author: { name: string; url: string | null } | null;
  license: { id: string | null; notes: string | null; redistribution: TemplateRedistribution };
  publishedAt: string | null;
  updatedAt: string;
  thumbnail: CatalogThumbnail | null;
  favicon: { url: string } | null;
  /** The original DESIGN.md or HTML source, unmodified. */
  source: TemplateSource | null;
  assets: TemplateAssetLink[];
  related: CatalogTemplate[];
}

export type TemplateDetail =
  | (TemplateDetailBase & {
      type: "design_md";
      designData: PublicTemplateDesignData | null;
      presentation: TemplateDesignPresentation | null;
    })
  | (TemplateDetailBase & {
      type: "html";
      package: TemplateFileLink | null;
      previewAvailable: boolean;
    });

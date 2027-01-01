import type { TemplateDesignDataV2 } from "./design-data-v2";

/**
 * Public presentation contract consumed by TPL-04 visual DESIGN.md documentation.
 * Contains zero internal parsing diagnostics, source associations, or admin review
 * metadata. Every optional section is omitted when absent instead of filled with
 * placeholder values.
 */

export interface TemplateDesignOverviewPresentation {
  name?: string;
  summary?: string;
  visualIdentity?: string;
  philosophy?: string;
  appearance?: "light" | "dark" | "mixed";
  personality?: string[];
  principles?: string[];
  sourceReference?: string;
  /** Distinguishes template-curated fallback metadata from document-authored copy. */
  origin: "document" | "template_metadata" | "mixed";
}

export interface TemplateDesignPresentation {
  schemaVersion: 1 | 2;
  origin: "authored" | "parsed" | "extraction";
  overview?: TemplateDesignOverviewPresentation;
  colors?: NonNullable<TemplateDesignDataV2["colors"]>;
  typography?: NonNullable<TemplateDesignDataV2["typography"]>;
  spacing?: NonNullable<TemplateDesignDataV2["spacing"]>;
  shapes?: NonNullable<TemplateDesignDataV2["shapes"]>;
  surfaces?: NonNullable<TemplateDesignDataV2["surfaces"]>;
  layout?: NonNullable<TemplateDesignDataV2["layout"]>;
  components?: NonNullable<TemplateDesignDataV2["components"]>;
  motion?: NonNullable<TemplateDesignDataV2["motion"]>;
  responsive?: NonNullable<TemplateDesignDataV2["responsive"]>;
  artDirection?: NonNullable<TemplateDesignDataV2["artDirection"]>;
  guidelines?: NonNullable<TemplateDesignDataV2["guidelines"]>;
  implementationGuidance?: NonNullable<TemplateDesignDataV2["implementationGuidance"]>;
  tokenDefinitions?: NonNullable<TemplateDesignDataV2["tokenDefinitions"]>;
}

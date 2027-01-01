import type { ValidatedVisualEvidence } from "~/features/scrape/types/design-evidence";
import type { DesignSettings } from "~/features/scrape/types/request";
import type { PreviewReport } from "~/features/scrape/types/results";
import type { ScrapeMode, ScrapeStatus } from "~/features/scrape/types/status";
import type {
  ImageExclusionCounts,
  ImageSkipCounts,
} from "~/features/scrape/utils/images/candidates";
import type {
  ExtractionErrorCode,
  ExtractionErrorSource,
  ExtractionFailureReason,
} from "~/lib/errors";

export type ScrapeImageDiscovery = "found" | "none" | "capture-failed" | "discovery-failed";
export type ScrapeImageOutcome = "complete" | "partial" | "empty" | "all-failed";

export interface ScrapeMetadata {
  mode?: ScrapeMode;
  stage?: ScrapeStatus;
  progress?: number;
  stageStartedAt?: string;
  activity?: string;
  activityStartedAt?: string;
  timings?: Record<string, number>;
  attempt?: number;
  capturedAt?: string;
  finalUrl?: string;
  viewport?: { width: number; height: number };
  captureMode?: string;
  htmlBytes?: number;
  previewHtmlBytes?: number;
  preview?: PreviewReport;
  responseReceived?: boolean;
  httpStatus?: number;
  resourceLoadTimedOut?: boolean;
  assetFetchFailures?: number;
  iframesInlined?: number;
  iframesSkipped?: number;
  visualEvidence?: ValidatedVisualEvidence;
  hasDesignEvidence?: boolean;
  designCaptureContexts?: {
    width: number;
    height: number;
    colorScheme: string;
    sourceUrl: string;
  }[];
  designSettings?: DesignSettings;
  htmlArtifactId?: string;
  previewHtmlArtifactId?: string;
  screenshotArtifactId?: string;
  errorMessage?: string;
  errorDetail?: ExtractionErrorCode | string;
  errorSource?: ExtractionErrorSource;
  failureReason?: ExtractionFailureReason;
  failedAtStage?: ScrapeStatus;
  retryAfterSeconds?: number;
  retryAfterExpiresAt?: string;
  workerHeartbeatAt?: string;
  workerHealth?: string;
  idempotencyKey?: string;
  designModelVersion?: number;
  designDocumentVersion?: number;
  /** Actual outcome of optional AI enrichment; never inferred from a document. */
  aiEnrichment?: "applied" | "unavailable";
  aiEnrichmentDetail?: string;
  aiEnrichmentCause?: string;
  /** Bounded AI-only retry state, persisted for cross-process coordination. */
  aiEnrichmentAttempts?: number;
  aiEnrichmentState?: "idle" | "running";
  aiEnrichmentToken?: string;
  aiEnrichmentLeaseExpiresAt?: string;
  aiEnrichmentUpdatedAt?: string;
  visitedPages?: number;
  discoveredPages?: number;
  completedPages?: number;
  skippedPages?: number;
  failedResources?: number;
  discoveredImages?: number;
  processedImages?: number;
  savedImages?: number;
  pendingImages?: number;
  duplicateCandidates?: number;
  duplicateAssets?: number;
  /** Candidates confirmed not to be image assets; never counted as failures. */
  excludedCandidates?: number;
  imageExclusionReasons?: ImageExclusionCounts;
  /** Relevant images omitted by an extraction limit. */
  limitedImages?: number;
  skippedCandidates?: number;
  imageSkipReasons?: ImageSkipCounts;
  imageDiscovery?: ScrapeImageDiscovery;
  imageOutcome?: ScrapeImageOutcome;
}

export interface CrawlHeading {
  id?: string;
  level: number;
  text: string;
}

export interface CrawlSection {
  id?: string;
  title: string | null;
  level: number | null;
  text: string;
}

export interface CrawlPageContent {
  outgoingPages?: string[];
  description: string | null;
  headings: string[];
  text: string;
  links: string[];
  images: string[];
  patterns: string[];
  headingLevels?: CrawlHeading[];
  sections?: CrawlSection[];
  internalLinks?: string[];
  externalLinks?: string[];
}

export interface ImageEvidence {
  sources: string[];
  alt: string | null;
  classificationReason?: string;
  dimensionError?: string;
}

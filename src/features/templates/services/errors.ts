/** One issue that keeps a template from being published. */
export interface PublicationIssue {
  code: string;
  message: string;
}

const TEMPLATE_ERROR_STATUS = {
  INVALID_REQUEST: 400,
  NOT_FOUND: 404,
  SLUG_TAKEN: 409,
  INVALID_STATE: 409,
  PUBLICATION_BLOCKED: 422,
  ARTIFACT_INVALID: 400,
  ARTIFACT_TOO_LARGE: 413,
  STORAGE_FAILED: 500,
} as const;

export type TemplateErrorCode = keyof typeof TEMPLATE_ERROR_STATUS;

export class TemplateError extends Error {
  readonly status: number;

  constructor(
    readonly code: TemplateErrorCode,
    message: string,
    readonly issues: PublicationIssue[] = [],
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "TemplateError";
    this.status = TEMPLATE_ERROR_STATUS[code];
  }
}

/** The single answer for missing, hidden, deleted and foreign resources. */
export function templateNotFound(): TemplateError {
  return new TemplateError("NOT_FOUND", "Template not found.");
}

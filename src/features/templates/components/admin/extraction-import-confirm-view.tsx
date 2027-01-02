import { Check, Code2, FileText, Minus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Notice } from "~/features/scrape/components/shared/notice";
import type { EligibleExtractionPreview } from "~/features/templates/types/creation";
import {
  apiImportFromExtraction,
  apiPreviewEligibleExtraction,
  createClientIdempotencyKey,
} from "./admin-creation-api";
import { formatByteSize } from "./admin-template-utils";

export function ExtractionImportConfirmView({
  scrapeId,
  onCreated,
  onBack,
  onCancel,
}: {
  scrapeId: string;
  onCreated: (templateId: string, intentId: string, completed: boolean) => void;
  onBack: () => void;
  onCancel: () => void;
}) {
  const [preview, setPreview] = useState<EligibleExtractionPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const idempotencyKeyRef = useRef<string>(createClientIdempotencyKey("tpl-import"));
  const busyRef = useRef(false);

  useEffect(() => {
    idempotencyKeyRef.current = createClientIdempotencyKey("tpl-import");
    setRightsConfirmed(false);
    setError(null);
    let active = true;
    setLoading(true);
    void apiPreviewEligibleExtraction(scrapeId)
      .then((result) => {
        if (active) setPreview(result);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : "Could not inspect extraction resources.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [scrapeId]);

  async function handleConfirm() {
    if (!preview?.eligible || !rightsConfirmed || busyRef.current) return;
    busyRef.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const intent = await apiImportFromExtraction({
        scrapeId: preview.id,
        rightsConfirmed: true,
        idempotencyKey: idempotencyKeyRef.current,
      });
      if (intent.status === "completed" && intent.templateId) {
        onCreated(intent.templateId, intent.id, true);
        return;
      }
      onCreated(intent.templateId ?? "", intent.id, false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create template draft.");
    } finally {
      busyRef.current = false;
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="admin-tpl-confirm-loading" aria-busy="true">
        <span className="admin-skeleton-bar" style={{ height: 140 }} />
        <span className="admin-skeleton-bar" style={{ width: "60%" }} />
        <span className="admin-skeleton-bar" style={{ width: "85%" }} />
      </div>
    );
  }

  if (!preview) {
    return (
      <div className="admin-tpl-confirm">
        <Notice tone="error">{error ?? "Extraction details could not be loaded."}</Notice>
        <div className="dialog__actions admin-tpl-ext-footer">
          <button type="button" className="button-secondary" onClick={onBack}>
            Back
          </button>
          <button type="button" className="button-secondary" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="admin-tpl-confirm">
      <div className="admin-tpl-confirm__shot">
        {preview.screenshotUrl ? (
          <img src={preview.screenshotUrl} alt={`${preview.websiteName} extraction screenshot`} />
        ) : (
          <div className="admin-tpl-confirm__shot-empty" aria-hidden="true">
            {preview.type === "design_md" ? (
              <FileText size={24} strokeWidth={1.5} />
            ) : (
              <Code2 size={24} strokeWidth={1.5} />
            )}
            <span>No screenshot stored</span>
          </div>
        )}
      </div>

      <div className="admin-tpl-confirm__identity">
        <p className="admin-tpl-confirm__name">{preview.websiteName}</p>
        <p className="admin-tpl-confirm__url">{preview.sourceUrl}</p>
      </div>

      <div className="admin-tpl-confirm__resources">
        <p className="admin-tpl-confirm__label">Available resources</p>
        <ul className="admin-tpl-checklist">
          {preview.resources.map((resource) => (
            <li
              key={`${resource.kind}-${resource.label}`}
              className={
                resource.available
                  ? "admin-tpl-checklist__item admin-tpl-checklist__item--done"
                  : "admin-tpl-checklist__item"
              }
            >
              <span className="admin-tpl-checklist__icon" aria-hidden="true">
                {resource.available ? (
                  <Check size={14} strokeWidth={2} />
                ) : (
                  <Minus size={14} strokeWidth={1.75} />
                )}
              </span>
              <span>
                <span>
                  {resource.label}
                  {resource.available && resource.byteLength !== null
                    ? ` · ${formatByteSize(resource.byteLength)}`
                    : ""}
                </span>
                {resource.detail ? (
                  <span className="admin-tpl-checklist__hint" style={{ display: "block" }}>
                    {resource.detail}
                  </span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      </div>

      {preview.type === "design_md" && preview.aiEnrichment === "unavailable" ? (
        <Notice tone="info">
          This DESIGN.md used deterministic extraction without AI enrichment. Review it carefully in
          the editor before publishing.
        </Notice>
      ) : null}

      {!preview.eligible ? (
        <Notice tone="error">
          {preview.ineligibleReason ?? "Required extraction artifacts are unavailable."}
        </Notice>
      ) : (
        <label className="admin-tpl-rights-check">
          <input
            type="checkbox"
            checked={rightsConfirmed}
            disabled={submitting}
            onChange={(event) => setRightsConfirmed(event.currentTarget.checked)}
          />
          <span>
            I have permission to reuse and redistribute the relevant extracted website resources.
          </span>
        </label>
      )}

      <p className="admin-tpl-dialog-text">
        A private template draft will be created. No extraction credits are charged.
      </p>

      {error ? <Notice tone="error">{error}</Notice> : null}

      <div className="dialog__actions admin-tpl-ext-footer">
        <button type="button" className="button-secondary" disabled={submitting} onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className="button-primary"
          disabled={!preview.eligible || !rightsConfirmed || submitting}
          onClick={() => void handleConfirm()}
        >
          {submitting ? "Creating draft…" : "Create template draft"}
        </button>
      </div>
    </div>
  );
}

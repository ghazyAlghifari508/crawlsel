import { ArrowLeft, ChevronRight, Clock, Code2, FileText, Globe, Upload } from "lucide-react";
import { useEffect, useState } from "react";
import { AdminDialog } from "~/features/admin/components/admin-page";
import type { EligibleExtractionItem } from "~/features/templates/types/creation";
import type { TemplateType } from "~/features/templates/types/template";
import { ExtractFromUrlView } from "./extract-from-url-view";
import { ExtractionImportConfirmView } from "./extraction-import-confirm-view";
import { ExtractionPickerView } from "./extraction-picker-view";

type DialogStep =
  | { kind: "choose" }
  | { kind: "upload_type" }
  | { kind: "from_extraction" }
  | { kind: "import_confirm"; scrapeId: string }
  | { kind: "extract_url" };

export function TemplateTypeDialog({
  open,
  onClose,
  onSelect,
  onImported,
  onExtractionStarted,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (type: TemplateType) => void;
  onImported?: (templateId: string, intentId: string, completed: boolean) => void;
  onExtractionStarted?: (intentId: string) => void;
}) {
  const [step, setStep] = useState<DialogStep>({ kind: "choose" });
  const [selectedExtraction, setSelectedExtraction] = useState<EligibleExtractionItem | null>(null);

  useEffect(() => {
    if (open) {
      setStep({ kind: "choose" });
      setSelectedExtraction(null);
    }
  }, [open]);

  const title =
    step.kind === "choose"
      ? "New template"
      : step.kind === "upload_type"
        ? "New template / Upload files"
        : step.kind === "from_extraction"
          ? "New template / From extraction"
          : step.kind === "import_confirm"
            ? "Create template from extraction"
            : "New template / Extract from URL";

  const description =
    step.kind === "choose"
      ? "Choose how to create your template."
      : step.kind === "upload_type"
        ? "Choose a template type."
        : undefined;

  const isWide = step.kind === "from_extraction" || step.kind === "extract_url";

  return (
    <AdminDialog
      open={open}
      wide={isWide}
      title={title}
      description={description}
      onClose={onClose}
      footer={
        step.kind === "choose" || step.kind === "upload_type" ? (
          <>
            {step.kind === "upload_type" ? (
              <button
                type="button"
                className="button-ghost"
                onClick={() => setStep({ kind: "choose" })}
              >
                <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />
                Back
              </button>
            ) : null}
            <button type="button" className="button-secondary" onClick={onClose}>
              Cancel
            </button>
          </>
        ) : undefined
      }
    >
      {step.kind === "choose" ? (
        <div className="admin-tpl-type-list">
          <button
            type="button"
            className="admin-tpl-type-option"
            onClick={() => setStep({ kind: "upload_type" })}
          >
            <span className="admin-tpl-type-option__icon" aria-hidden="true">
              <Upload size={18} strokeWidth={1.75} />
            </span>
            <span className="admin-tpl-type-option__copy">
              <span className="admin-tpl-type-option__title">Upload files</span>
              <span className="admin-tpl-type-option__desc">Upload your own template files.</span>
            </span>
            <ChevronRight
              size={16}
              strokeWidth={1.75}
              className="admin-tpl-type-option__chevron"
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            className="admin-tpl-type-option"
            onClick={() => setStep({ kind: "from_extraction" })}
          >
            <span className="admin-tpl-type-option__icon" aria-hidden="true">
              <Clock size={18} strokeWidth={1.75} />
            </span>
            <span className="admin-tpl-type-option__copy">
              <span className="admin-tpl-type-option__title">From extraction</span>
              <span className="admin-tpl-type-option__desc">Use a completed extraction.</span>
            </span>
            <ChevronRight
              size={16}
              strokeWidth={1.75}
              className="admin-tpl-type-option__chevron"
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            className="admin-tpl-type-option"
            onClick={() => setStep({ kind: "extract_url" })}
          >
            <span className="admin-tpl-type-option__icon" aria-hidden="true">
              <Globe size={18} strokeWidth={1.75} />
            </span>
            <span className="admin-tpl-type-option__copy">
              <span className="admin-tpl-type-option__title">Extract from URL</span>
              <span className="admin-tpl-type-option__desc">Extract a website directly.</span>
            </span>
            <ChevronRight
              size={16}
              strokeWidth={1.75}
              className="admin-tpl-type-option__chevron"
              aria-hidden="true"
            />
          </button>
        </div>
      ) : null}

      {step.kind === "upload_type" ? (
        <div className="admin-tpl-type-list">
          <button
            type="button"
            className="admin-tpl-type-option"
            onClick={() => onSelect("design_md")}
          >
            <span className="admin-tpl-type-option__icon" aria-hidden="true">
              <FileText size={18} strokeWidth={1.75} />
            </span>
            <span className="admin-tpl-type-option__copy">
              <span className="admin-tpl-type-option__title">DESIGN.md</span>
              <span className="admin-tpl-type-option__desc">Design systems and visual guides</span>
            </span>
            <ChevronRight
              size={16}
              strokeWidth={1.75}
              className="admin-tpl-type-option__chevron"
              aria-hidden="true"
            />
          </button>

          <button type="button" className="admin-tpl-type-option" onClick={() => onSelect("html")}>
            <span className="admin-tpl-type-option__icon" aria-hidden="true">
              <Code2 size={18} strokeWidth={1.75} />
            </span>
            <span className="admin-tpl-type-option__copy">
              <span className="admin-tpl-type-option__title">HTML</span>
              <span className="admin-tpl-type-option__desc">Ready-to-use website templates</span>
            </span>
            <ChevronRight
              size={16}
              strokeWidth={1.75}
              className="admin-tpl-type-option__chevron"
              aria-hidden="true"
            />
          </button>
        </div>
      ) : null}

      {step.kind === "from_extraction" ? (
        <>
          <button
            type="button"
            className="admin-tpl-dialog-back"
            onClick={() => setStep({ kind: "choose" })}
          >
            <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />
            All creation options
          </button>
          <ExtractionPickerView
            selectedId={selectedExtraction?.id ?? null}
            onSelect={setSelectedExtraction}
            onSwitchToExtract={() => setStep({ kind: "extract_url" })}
            onContinue={(item) => setStep({ kind: "import_confirm", scrapeId: item.id })}
            onCancel={onClose}
          />
        </>
      ) : null}

      {step.kind === "import_confirm" ? (
        <>
          <button
            type="button"
            className="admin-tpl-dialog-back"
            onClick={() => setStep({ kind: "from_extraction" })}
          >
            <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />
            Back to extractions
          </button>
          <ExtractionImportConfirmView
            scrapeId={step.scrapeId}
            onBack={() => setStep({ kind: "from_extraction" })}
            onCancel={onClose}
            onCreated={(templateId, intentId, completed) => {
              onImported?.(templateId, intentId, completed);
            }}
          />
        </>
      ) : null}

      {step.kind === "extract_url" ? (
        <>
          <button
            type="button"
            className="admin-tpl-dialog-back"
            onClick={() => setStep({ kind: "choose" })}
          >
            <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />
            All creation options
          </button>
          <ExtractFromUrlView
            onCancel={onClose}
            onStarted={(intentId) => {
              onExtractionStarted?.(intentId);
            }}
          />
        </>
      ) : null}
    </AdminDialog>
  );
}

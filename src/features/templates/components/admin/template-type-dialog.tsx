import { ChevronRight, Code2, FileText } from "lucide-react";
import { AdminDialog } from "~/features/admin/components/admin-page";
import type { TemplateType } from "~/features/templates/types/template";

export function TemplateTypeDialog({
  open,
  onClose,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (type: TemplateType) => void;
}) {
  return (
    <AdminDialog
      open={open}
      title="New template"
      description="Choose a template type."
      onClose={onClose}
      footer={
        <button type="button" className="button-secondary" onClick={onClose}>
          Cancel
        </button>
      }
    >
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
    </AdminDialog>
  );
}

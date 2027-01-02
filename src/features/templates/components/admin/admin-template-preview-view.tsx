import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { TemplateDetailView } from "~/features/templates/components/detail/detail-view";
import { HtmlTemplateDetail } from "~/features/templates/components/detail/html-detail";
import type { AdminTemplate } from "~/features/templates/types/admin";
import type { TemplateDetail } from "~/features/templates/types/detail";
import { TEMPLATE_STATUS_LABELS } from "./admin-template-utils";

/**
 * Administrator preview reusing the exact TPL-04 and TPL-05 user-facing detail
 * layouts behind the administrator route guard.
 */
export function AdminTemplatePreviewView({
  template,
  detail,
}: {
  template: AdminTemplate;
  detail: TemplateDetail;
}) {
  return (
    <div>
      <div className="admin-tpl-preview-banner">
        <Link
          to="/admin/templates/$templateId/edit"
          params={{ templateId: template.id }}
          className="admin-back-link"
        >
          <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />
          Back to editor
        </Link>
        <span className="admin-tpl-preview-banner__label">
          Administrator preview · {TEMPLATE_STATUS_LABELS[template.status]}
        </span>
      </div>

      {detail.type === "html" ? (
        <HtmlTemplateDetail key={detail.id} detail={detail} />
      ) : (
        <TemplateDetailView key={detail.id} detail={detail} />
      )}
    </div>
  );
}

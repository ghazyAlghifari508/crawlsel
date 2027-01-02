import { Link } from "@tanstack/react-router";
import { FileText, Plus, Search } from "lucide-react";
import { formatShortUtcDate, formatUtcTime } from "~/features/admin/components/admin-format";
import {
  AdminEmptyState,
  AdminTableSkeleton,
  AdminTableSurface,
} from "~/features/admin/components/admin-page";
import { TYPE_LABELS, templateCategoryLabel } from "~/features/templates/components/labels";
import type { AdminTemplate, AdminTemplatePage } from "~/features/templates/types/admin";
import { TEMPLATE_STATUS_LABELS } from "./admin-template-utils";
import { type TemplateLifecycleActionType, TemplateRowMenu } from "./template-row-menu";

export function AdminTemplatesTable({
  data,
  loading,
  onClearFilters,
  onNewTemplate,
  onLifecycle,
}: {
  data: AdminTemplatePage;
  loading: boolean;
  onClearFilters: () => void;
  onNewTemplate: () => void;
  onLifecycle: (action: TemplateLifecycleActionType, template: AdminTemplate) => void;
}) {
  return (
    <AdminTableSurface>
      <table className="admin-table">
        <thead>
          <tr>
            <th scope="col">Template</th>
            <th scope="col">Type</th>
            <th scope="col">Status</th>
            <th scope="col" className="admin-col-date admin-col-optional">
              Updated
            </th>
            <th scope="col" className="admin-col-actions">
              <span className="visually-hidden">Actions</span>
            </th>
          </tr>
        </thead>
        {loading ? (
          <AdminTableSkeleton columns={5} rows={Math.min(Math.max(data.items.length, 4), 6)} />
        ) : data.items.length > 0 ? (
          <tbody>
            {data.items.map((item) => {
              const thumbnail = item.artifacts.find((artifact) => artifact.kind === "thumbnail");
              const updatedIso = new Date(item.updatedAt).toISOString();
              return (
                <tr key={item.id}>
                  <td>
                    <div className="admin-tpl-cell">
                      <div className="admin-tpl-thumb" aria-hidden="true">
                        {thumbnail ? (
                          <img
                            src={`/api/templates/${encodeURIComponent(item.slug)}/thumbnail?v=${encodeURIComponent(thumbnail.id)}`}
                            alt=""
                            loading="lazy"
                          />
                        ) : (
                          <FileText size={16} strokeWidth={1.6} />
                        )}
                      </div>
                      <div className="admin-tpl-cell__copy">
                        <Link
                          to="/admin/templates/$templateId/edit"
                          params={{ templateId: item.id }}
                          className="admin-cell-primary admin-subtle-link admin-truncate"
                          title={item.name}
                        >
                          {item.name}
                        </Link>
                        <span className="admin-cell-secondary admin-truncate">
                          {item.category ? templateCategoryLabel(item.category) : "Uncategorized"}
                        </span>
                      </div>
                    </div>
                  </td>
                  <td className="admin-tpl-nowrap">{TYPE_LABELS[item.type]}</td>
                  <td className="admin-tpl-nowrap">
                    <span
                      className={
                        item.status === "published"
                          ? "admin-tpl-status admin-tpl-status--published"
                          : "admin-tpl-status"
                      }
                    >
                      {TEMPLATE_STATUS_LABELS[item.status]}
                    </span>
                  </td>
                  <td className="admin-col-date admin-col-optional">
                    <span className="admin-cell-primary">{formatShortUtcDate(updatedIso)}</span>
                    <span className="admin-cell-secondary">{formatUtcTime(updatedIso)}</span>
                  </td>
                  <td className="admin-col-actions">
                    <TemplateRowMenu
                      template={item}
                      onLifecycle={(action) => onLifecycle(action, item)}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        ) : null}
      </table>
      {!loading && data.items.length === 0 ? (
        data.hasAny ? (
          <AdminEmptyState
            media={<Search size={20} strokeWidth={1.75} />}
            title="No matching templates"
            description="Try a different search or filter."
            action={
              <button type="button" className="button-secondary" onClick={onClearFilters}>
                Clear filters
              </button>
            }
          />
        ) : (
          <AdminEmptyState
            media={<FileText size={20} strokeWidth={1.75} />}
            title="No templates yet"
            description="Add a DESIGN.md or HTML template."
            action={
              <button type="button" className="button-primary" onClick={onNewTemplate}>
                <Plus size={16} strokeWidth={2} aria-hidden="true" />
                New template
              </button>
            }
          />
        )
      ) : null}
    </AdminTableSurface>
  );
}

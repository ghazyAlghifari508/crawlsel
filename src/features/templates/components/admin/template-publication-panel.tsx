import { ArrowUpRight, CheckCircle2, Circle } from "lucide-react";
import { formatUtc } from "~/features/admin/components/admin-format";
import type { PublicationIssue } from "~/features/templates/services/errors";
import type { AdminTemplate } from "~/features/templates/types/admin";
import type { TemplateType } from "~/features/templates/types/template";
import { buildPublicationChecklist, TEMPLATE_STATUS_LABELS } from "./admin-template-utils";

export function TemplatePublicationPanel({
  type,
  template,
  issues,
  dirty,
  busy,
  onUnpublish,
  onDelete,
}: {
  type: TemplateType;
  template: AdminTemplate | null;
  issues: readonly PublicationIssue[];
  dirty: boolean;
  busy: boolean;
  onUnpublish: () => void;
  onDelete: () => void;
}) {
  const status = template?.status ?? "draft";
  const isPublished = status === "published";
  const checklist = buildPublicationChecklist(type, issues, Boolean(template));
  const remaining = checklist.filter((item) => !item.complete).length;

  return (
    <aside className="admin-tpl-pub-panel" aria-label="Publication">
      <h2 className="admin-tpl-pub-panel__title">Publication</h2>

      <dl className="admin-tpl-pub-meta">
        <div className="admin-tpl-pub-meta__row">
          <dt>Status</dt>
          <dd>{TEMPLATE_STATUS_LABELS[status]}</dd>
        </div>
        {template ? (
          <>
            <div className="admin-tpl-pub-meta__row">
              <dt>Created</dt>
              <dd>{formatUtc(new Date(template.createdAt).toISOString())}</dd>
            </div>
            <div className="admin-tpl-pub-meta__row">
              <dt>Last updated</dt>
              <dd>{formatUtc(new Date(template.updatedAt).toISOString())}</dd>
            </div>
            {template.publishedAt ? (
              <div className="admin-tpl-pub-meta__row">
                <dt>Published at</dt>
                <dd>{formatUtc(new Date(template.publishedAt).toISOString())}</dd>
              </div>
            ) : null}
          </>
        ) : null}
      </dl>

      <hr className="admin-tpl-pub-divider" />

      {isPublished && template ? (
        <div className="admin-tpl-pub-actions">
          <p className="admin-tpl-dialog-text">
            Published templates are locked so incomplete edits never appear in the public catalog.
            Unpublish to edit metadata or replace resources.
          </p>
          <a
            href={`/templates/${encodeURIComponent(template.slug)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="button-secondary"
          >
            View published template
            <ArrowUpRight size={15} strokeWidth={1.75} aria-hidden="true" />
          </a>
          <button type="button" className="button-secondary" disabled={busy} onClick={onUnpublish}>
            Unpublish
          </button>
        </div>
      ) : (
        <>
          <div>
            <p className="admin-tpl-pub-panel__title">Publication requirements</p>
            <p className="admin-tpl-checklist__hint">
              {!template
                ? "Save the draft to run server-side publication checks."
                : remaining === 0
                  ? dirty
                    ? "Save your draft changes to re-verify requirements."
                    : "All server-side requirements are met."
                  : `${remaining} ${remaining === 1 ? "requirement" : "requirements"} remaining.`}
            </p>
          </div>

          <ul className="admin-tpl-checklist">
            {checklist.map((item) => (
              <li
                key={item.key}
                className={
                  item.complete
                    ? "admin-tpl-checklist__item admin-tpl-checklist__item--done"
                    : "admin-tpl-checklist__item"
                }
              >
                {item.complete ? (
                  <CheckCircle2
                    size={15}
                    strokeWidth={1.75}
                    className="admin-tpl-checklist__icon"
                    aria-hidden="true"
                  />
                ) : (
                  <Circle
                    size={15}
                    strokeWidth={1.75}
                    className="admin-tpl-checklist__icon"
                    aria-hidden="true"
                  />
                )}
                <div>
                  <span>
                    <span className="visually-hidden">
                      {item.complete ? "Complete: " : "Incomplete: "}
                    </span>
                    {item.label}
                  </span>
                  {item.messages.map((message) => (
                    <p key={message} className="admin-tpl-checklist__hint">
                      {message}
                    </p>
                  ))}
                </div>
              </li>
            ))}
          </ul>

          {template ? (
            <>
              <hr className="admin-tpl-pub-divider" />
              <div className="admin-tpl-pub-actions">
                <button type="button" className="button-ghost" disabled={busy} onClick={onDelete}>
                  Delete template
                </button>
              </div>
            </>
          ) : null}
        </>
      )}
    </aside>
  );
}

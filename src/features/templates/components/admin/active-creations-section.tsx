import { Link } from "@tanstack/react-router";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { TYPE_LABELS } from "~/features/templates/components/labels";
import type { TemplateCreationIntentSummary } from "~/features/templates/types/creation";

/**
 * Renders only while the requesting administrator has non-completed creation
 * operations (in-flight extraction, draft preparation, or recoverable failure).
 */
export function ActiveCreationsSection({
  items,
}: {
  items: readonly TemplateCreationIntentSummary[];
}) {
  if (items.length === 0) return null;

  return (
    <section className="admin-tpl-active-creations" aria-labelledby="active-creations-heading">
      <h2 id="active-creations-heading" className="admin-tpl-active-creations__heading">
        Active creation
      </h2>
      <ul className="admin-tpl-active-creations__list">
        {items.map((item) => {
          const isFailed =
            item.status === "extraction_failed" || item.status === "ingestion_failed";
          const isReady = item.status === "ready_to_ingest";
          return (
            <li key={item.id} className="admin-tpl-active-card">
              <div className="admin-tpl-active-card__main">
                <span className="admin-tpl-active-card__icon" aria-hidden="true">
                  {isFailed ? (
                    <AlertCircle size={16} strokeWidth={1.75} />
                  ) : isReady ? (
                    <CheckCircle2 size={16} strokeWidth={1.75} />
                  ) : (
                    <Loader2 size={16} strokeWidth={1.75} className="spin" />
                  )}
                </span>
                <div className="admin-tpl-active-card__copy">
                  <span className="admin-tpl-active-card__host">{item.sourceHostname}</span>
                  <span className="admin-tpl-active-card__meta">
                    {TYPE_LABELS[item.templateType]} · {item.stageLabel}
                  </span>
                </div>
              </div>
              <Link
                to="/admin/templates/creating/$intentId"
                params={{ intentId: item.id }}
                className="button-secondary button--small"
              >
                View progress
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

import { ArrowLeftIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { templatesCopy } from "~/config/copy-templates";
import { Notice } from "~/features/scrape/components/shared/notice";
import type { TemplateEntry } from "~/features/templates/services/entry";
import { TYPE_LABELS, templateCategoryLabel } from "./labels";

/**
 * Minimum protected destination for this phase. It proves the authenticated
 * route flow with real, server-authorized identity and states plainly that the
 * copy, download and preview features arrive with the detail phases; it never
 * renders source content or offers an action that does not work yet.
 */
export function TemplateEntryView({ entry }: { entry: TemplateEntry }) {
  return (
    <div className="workspace-page template-entry">
      <Link to="/templates" className="template-entry__back">
        <ArrowLeftIcon size={14} weight="bold" aria-hidden="true" />
        <span>{templatesCopy.detail.back}</span>
      </Link>

      <h1 className="template-entry__title">{entry.name}</h1>
      <p className="template-entry__meta">
        <span>{TYPE_LABELS[entry.type]}</span>
        {entry.category ? (
          <>
            <span aria-hidden="true" className="template-entry__separator">
              ·
            </span>
            <span>{templateCategoryLabel(entry.category)}</span>
          </>
        ) : null}
      </p>
      {entry.shortDescription ? (
        <p className="template-entry__description">{entry.shortDescription}</p>
      ) : null}

      <div className="template-entry__notice">
        <Notice title={templatesCopy.detail.unavailableTitle}>
          {templatesCopy.detail.unavailableBody}
        </Notice>
      </div>
    </div>
  );
}

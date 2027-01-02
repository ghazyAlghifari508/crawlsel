import { Pencil } from "lucide-react";
import type { TemplateDesignDataV2 } from "~/features/templates/types/design-data";
import type {
  DesignReviewOverrides,
  ParsingConflict,
} from "~/features/templates/types/design-review";
import { isSafeColor } from "~/lib/css-safety";
import type { ReviewEditTarget, ReviewTab } from "./review-edit-types";

export function DesignReviewList({
  activeTab,
  designData,
  conflicts,
  overrides,
  readOnly,
  onEdit,
}: {
  activeTab: ReviewTab;
  designData: TemplateDesignDataV2;
  conflicts: readonly ParsingConflict[];
  overrides: DesignReviewOverrides;
  readOnly: boolean;
  onEdit: (target: ReviewEditTarget) => void;
}) {
  const editButton = (label: string, target: ReviewEditTarget) =>
    !readOnly ? (
      <button
        type="button"
        className="admin-icon-btn"
        aria-label={`Edit ${label}`}
        onClick={() => onEdit(target)}
      >
        <Pencil size={15} strokeWidth={1.75} aria-hidden="true" />
      </button>
    ) : null;

  return (
    <ul className="admin-tpl-review-list">
      {activeTab === "colors" &&
        designData.colors?.entries.map((entry) => {
          const ov = overrides.colorOverrides?.find((x) => x.targetId === entry.id);
          const displayVal = ov?.resolvedValue ?? entry.resolvedValue ?? entry.authoredValue;
          return (
            <li key={entry.id} className="admin-tpl-review-row">
              <div className="admin-tpl-review-entry">
                <span
                  className="admin-tpl-swatch"
                  style={isSafeColor(displayVal) ? { backgroundColor: displayVal } : undefined}
                  aria-hidden="true"
                />
                <div className="admin-tpl-cell__copy">
                  <span className="admin-cell-primary">
                    {ov?.displayName ?? entry.name}
                    {ov ? (
                      <span className="admin-inline-meta">
                        {" "}
                        · {ov.status === "needs_review" ? "Needs review" : "Overridden"}
                      </span>
                    ) : null}
                  </span>
                  <span className="admin-cell-secondary admin-mono">{displayVal}</span>
                  {(ov?.usage ?? entry.usage ?? entry.role) ? (
                    <span className="admin-cell-secondary">
                      {ov?.usage ?? entry.usage ?? entry.role}
                    </span>
                  ) : null}
                </div>
              </div>
              {editButton(entry.name, {
                category: "color",
                id: entry.id,
                name: ov?.displayName ?? entry.name,
                role: ov?.role ?? entry.role ?? "",
                group: ov?.group ?? entry.group ?? "",
                usage: ov?.usage ?? entry.usage ?? "",
                resolvedValue: ov?.resolvedValue ?? entry.resolvedValue ?? "",
                authoredValue: entry.authoredValue,
                hasOverride: Boolean(ov),
              })}
            </li>
          );
        })}

      {activeTab === "typography" &&
        designData.typography?.scale.map((entry) => {
          const ov = overrides.typographyOverrides?.find((x) => x.targetId === entry.id);
          return (
            <li key={entry.id} className="admin-tpl-review-row">
              <div className="admin-tpl-cell__copy">
                <span className="admin-cell-primary">
                  {ov?.name ?? entry.name}
                  {ov ? <span className="admin-inline-meta"> · Overridden</span> : null}
                </span>
                <span className="admin-cell-secondary admin-mono">
                  {[entry.fontFamily, entry.fontSize, entry.fontWeight].filter(Boolean).join(" · ")}
                </span>
              </div>
              {editButton(entry.name, {
                category: "typography",
                id: entry.id,
                name: ov?.name ?? entry.name,
                role: ov?.role ?? entry.role ?? "",
                usage: ov?.usage ?? entry.usage ?? "",
                hasOverride: Boolean(ov),
              })}
            </li>
          );
        })}

      {activeTab === "spacing" &&
        designData.spacing?.scale.map((entry) => {
          const ov = overrides.spacingOverrides?.find((x) => x.targetId === entry.id);
          return (
            <li key={entry.id} className="admin-tpl-review-row">
              <div className="admin-tpl-cell__copy">
                <span className="admin-cell-primary">
                  {ov?.name ?? entry.name}
                  {ov ? <span className="admin-inline-meta"> · Overridden</span> : null}
                </span>
                <span className="admin-cell-secondary admin-mono">
                  {ov?.resolvedValue ?? entry.resolvedValue ?? entry.authoredValue}
                </span>
              </div>
              {editButton(entry.name, {
                category: "spacing",
                id: entry.id,
                name: ov?.name ?? entry.name,
                usage: ov?.usage ?? entry.usage ?? "",
                resolvedValue: ov?.resolvedValue ?? entry.resolvedValue ?? "",
                authoredValue: entry.authoredValue,
                hasOverride: Boolean(ov),
              })}
            </li>
          );
        })}

      {activeTab === "shapes" &&
        designData.shapes?.radii.map((entry) => {
          const ov = overrides.shapeOverrides?.find((x) => x.targetId === entry.id);
          return (
            <li key={entry.id} className="admin-tpl-review-row">
              <div className="admin-tpl-cell__copy">
                <span className="admin-cell-primary">
                  {ov?.name ?? entry.name}
                  {ov ? <span className="admin-inline-meta"> · Overridden</span> : null}
                </span>
                <span className="admin-cell-secondary admin-mono">
                  {ov?.resolvedValue ?? entry.resolvedValue ?? entry.authoredValue}
                </span>
              </div>
              {editButton(entry.name, {
                category: "shape",
                id: entry.id,
                name: ov?.name ?? entry.name,
                usage: ov?.usage ?? entry.usage ?? "",
                resolvedValue: ov?.resolvedValue ?? entry.resolvedValue ?? "",
                authoredValue: entry.authoredValue,
                hasOverride: Boolean(ov),
              })}
            </li>
          );
        })}

      {activeTab === "surfaces" && (
        <>
          {designData.surfaces?.surfaces.map((entry) => {
            const ov = overrides.surfaceOverrides?.find((x) => x.targetId === entry.id);
            return (
              <li key={entry.id} className="admin-tpl-review-row">
                <div className="admin-tpl-cell__copy">
                  <span className="admin-cell-primary">
                    {ov?.name ?? entry.name}
                    {ov ? <span className="admin-inline-meta"> · Overridden</span> : null}
                  </span>
                  <span className="admin-cell-secondary">
                    {ov?.usage ?? entry.usage ?? entry.role}
                  </span>
                </div>
                {editButton(entry.name, {
                  category: "surface",
                  id: entry.id,
                  name: ov?.name ?? entry.name,
                  usage: ov?.usage ?? entry.usage ?? "",
                  hasOverride: Boolean(ov),
                })}
              </li>
            );
          })}
          {designData.surfaces?.elevation.map((entry) => {
            const ov = overrides.elevationOverrides?.find((x) => x.targetId === entry.id);
            return (
              <li key={entry.id} className="admin-tpl-review-row">
                <div className="admin-tpl-cell__copy">
                  <span className="admin-cell-primary">
                    {ov?.name ?? entry.name}
                    {ov ? <span className="admin-inline-meta"> · Overridden</span> : null}
                  </span>
                  <span className="admin-cell-secondary admin-mono">
                    {ov?.resolvedValue ?? entry.resolvedValue ?? entry.authoredValue}
                  </span>
                </div>
                {editButton(entry.name, {
                  category: "elevation",
                  id: entry.id,
                  name: ov?.name ?? entry.name,
                  usage: ov?.usage ?? entry.usage ?? "",
                  resolvedValue: ov?.resolvedValue ?? entry.resolvedValue ?? "",
                  authoredValue: entry.authoredValue,
                  hasOverride: Boolean(ov),
                })}
              </li>
            );
          })}
        </>
      )}

      {activeTab === "components" &&
        designData.components?.map((entry) => {
          const ov = overrides.componentOverrides?.find((x) => x.targetId === entry.id);
          return (
            <li key={entry.id} className="admin-tpl-review-row">
              <div className="admin-tpl-cell__copy">
                <span className="admin-cell-primary">
                  {ov?.name ?? entry.name}
                  {ov ? <span className="admin-inline-meta"> · Overridden</span> : null}
                </span>
                {(ov?.description ?? entry.description) ? (
                  <span className="admin-cell-secondary">
                    {ov?.description ?? entry.description}
                  </span>
                ) : null}
              </div>
              {editButton(entry.name, {
                category: "component",
                id: entry.id,
                name: ov?.name ?? entry.name,
                description: ov?.description ?? entry.description ?? "",
                hasOverride: Boolean(ov),
              })}
            </li>
          );
        })}

      {activeTab === "conflicts" &&
        conflicts.map((conflict) => {
          const res = overrides.conflictResolutions?.find((r) => r.conflictId === conflict.id);
          const resolved =
            Boolean(res) || overrides.resolvedConflictIds?.includes(conflict.id) === true;
          return (
            <li key={conflict.id} className="admin-tpl-review-row">
              <div className="admin-tpl-cell__copy">
                <span className="admin-cell-primary">
                  {conflict.key}
                  <span className="admin-inline-meta">
                    {" "}
                    · {resolved ? "Resolved" : "Unresolved"}
                  </span>
                </span>
                <span className="admin-cell-secondary">
                  {res?.selectedValue
                    ? `Selected: ${res.selectedValue}`
                    : conflict.candidates.map((c) => c.value).join(" vs ")}
                </span>
              </div>
              {!readOnly ? (
                <button
                  type="button"
                  className="button-secondary button--small"
                  onClick={() =>
                    onEdit({
                      category: "conflict",
                      conflict,
                      selectedValue: res?.selectedValue ?? "",
                      note: res?.note ?? "",
                      hasOverride: resolved,
                    })
                  }
                >
                  Resolve
                </button>
              ) : null}
            </li>
          );
        })}
    </ul>
  );
}

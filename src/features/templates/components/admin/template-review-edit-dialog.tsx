import { useEffect, useState } from "react";
import { AdminDialog } from "~/features/admin/components/admin-page";
import {
  type ReviewEditSavePayload,
  type ReviewEditTarget,
  validateReviewCssOverride,
} from "./review-edit-types";

const TITLES: Record<ReviewEditTarget["category"], string> = {
  color: "Edit color",
  typography: "Edit typography style",
  spacing: "Edit spacing token",
  shape: "Edit radius token",
  surface: "Edit surface",
  elevation: "Edit elevation",
  component: "Edit component",
  conflict: "Resolve conflict",
};

const opt = (value: string) => (value.trim() ? value.trim() : undefined);

export function TemplateReviewEditDialog({
  target,
  onClose,
  onSave,
  onReset,
}: {
  target: ReviewEditTarget | null;
  onClose: () => void;
  onSave: (payload: ReviewEditSavePayload) => void;
  onReset: (target: ReviewEditTarget) => void;
}) {
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [group, setGroup] = useState("");
  const [usage, setUsage] = useState("");
  const [description, setDescription] = useState("");
  const [resolvedValue, setResolvedValue] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    if (!target) return;
    if (target.category === "color") {
      setName(target.name);
      setRole(target.role);
      setGroup(target.group);
      setUsage(target.usage);
      setResolvedValue(target.resolvedValue);
    } else if (target.category === "typography") {
      setName(target.name);
      setRole(target.role);
      setUsage(target.usage);
    } else if (
      target.category === "spacing" ||
      target.category === "shape" ||
      target.category === "elevation"
    ) {
      setName(target.name);
      setUsage(target.usage);
      setResolvedValue(target.resolvedValue);
    } else if (target.category === "surface") {
      setName(target.name);
      setUsage(target.usage);
    } else if (target.category === "component") {
      setName(target.name);
      setDescription(target.description);
    } else if (target.category === "conflict") {
      setResolvedValue(target.selectedValue || target.conflict.candidates[0]?.value || "");
      setNote(target.note);
    }
  }, [target]);

  if (!target) return null;

  function submit() {
    if (!target) return;
    setError(null);
    if (target.category === "conflict") {
      if (!resolvedValue.trim()) {
        setError("Select or enter the value that matches the intended design.");
        return;
      }
      onSave({
        category: "conflict",
        conflictId: target.conflict.id,
        selectedValue: resolvedValue.trim(),
        note: opt(note),
      });
      return;
    }

    const cssErr = validateReviewCssOverride(target.category, resolvedValue.trim());
    if (cssErr) {
      setError(cssErr);
      return;
    }

    if (target.category === "color") {
      onSave({
        category: "color",
        id: target.id,
        displayName: opt(name),
        role: opt(role),
        group: opt(group),
        usage: opt(usage),
        resolvedValue: opt(resolvedValue),
      });
    } else if (target.category === "typography") {
      onSave({
        category: "typography",
        id: target.id,
        name: opt(name),
        role: opt(role),
        usage: opt(usage),
      });
    } else if (
      target.category === "spacing" ||
      target.category === "shape" ||
      target.category === "elevation"
    ) {
      onSave({
        category: target.category,
        id: target.id,
        name: opt(name),
        usage: opt(usage),
        resolvedValue: opt(resolvedValue),
      });
    } else if (target.category === "surface") {
      onSave({ category: "surface", id: target.id, name: opt(name), usage: opt(usage) });
    } else {
      onSave({
        category: "component",
        id: target.id,
        name: opt(name),
        description: opt(description),
      });
    }
  }

  return (
    <AdminDialog
      open={Boolean(target)}
      title={TITLES[target.category]}
      description="Overrides affect structured documentation only. Original DESIGN.md stays unchanged."
      onClose={onClose}
      footer={
        <>
          {target.hasOverride ? (
            <button type="button" className="button-ghost" onClick={() => onReset(target)}>
              Reset override
            </button>
          ) : null}
          <button type="button" className="button-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="button-primary" onClick={submit}>
            Save
          </button>
        </>
      }
    >
      <div className="admin-dialog-stack">
        {target.category === "conflict" ? (
          <>
            <p className="admin-tpl-dialog-lead">{target.conflict.key}</p>
            <div className="field-group">
              <span className="field-label">Observed values</span>
              <div className="admin-tpl-type-list">
                {target.conflict.candidates.map((candidate) => (
                  <label
                    key={`${candidate.value}-${candidate.line ?? "x"}`}
                    className="toggle-field"
                  >
                    <span>
                      <span className="admin-mono">{candidate.value}</span>
                      {candidate.heading ? (
                        <span className="admin-muted-block">{candidate.heading}</span>
                      ) : null}
                    </span>
                    <input
                      type="radio"
                      name="conflict-candidate"
                      checked={resolvedValue === candidate.value}
                      onChange={() => setResolvedValue(candidate.value)}
                    />
                  </label>
                ))}
              </div>
            </div>
            <div className="field-group">
              <label htmlFor="rev-conflict-value" className="field-label">
                Selected value
              </label>
              <input
                id="rev-conflict-value"
                type="text"
                className="field field--mono"
                value={resolvedValue}
                onChange={(event) => setResolvedValue(event.currentTarget.value)}
              />
            </div>
            <div className="field-group">
              <label htmlFor="rev-conflict-note" className="field-label">
                Resolution note <span className="field-unit">(optional)</span>
              </label>
              <textarea
                id="rev-conflict-note"
                className="field admin-tpl-textarea"
                value={note}
                onChange={(event) => setNote(event.currentTarget.value)}
              />
            </div>
          </>
        ) : (
          <>
            <div className="field-group">
              <label htmlFor="rev-name" className="field-label">
                Name
              </label>
              <input
                id="rev-name"
                type="text"
                className="field"
                value={name}
                onChange={(event) => setName(event.currentTarget.value)}
              />
            </div>
            {target.category === "color" || target.category === "typography" ? (
              <div className="field-group">
                <label htmlFor="rev-role" className="field-label">
                  Role
                </label>
                <input
                  id="rev-role"
                  type="text"
                  className="field"
                  value={role}
                  onChange={(event) => setRole(event.currentTarget.value)}
                />
              </div>
            ) : null}
            {target.category === "color" ? (
              <div className="field-group">
                <label htmlFor="rev-group" className="field-label">
                  Group
                </label>
                <input
                  id="rev-group"
                  type="text"
                  className="field"
                  value={group}
                  onChange={(event) => setGroup(event.currentTarget.value)}
                />
              </div>
            ) : null}
            {target.category === "color" ||
            target.category === "spacing" ||
            target.category === "shape" ||
            target.category === "elevation" ? (
              <div className="field-group">
                <label htmlFor="rev-css-value" className="field-label">
                  CSS value <span className="field-unit">(source: {target.authoredValue})</span>
                </label>
                <input
                  id="rev-css-value"
                  type="text"
                  className="field field--mono"
                  value={resolvedValue}
                  placeholder={target.authoredValue}
                  onChange={(event) => setResolvedValue(event.currentTarget.value)}
                />
              </div>
            ) : null}
            {target.category === "component" ? (
              <div className="field-group">
                <label htmlFor="rev-desc" className="field-label">
                  Description
                </label>
                <textarea
                  id="rev-desc"
                  className="field admin-tpl-textarea"
                  value={description}
                  onChange={(event) => setDescription(event.currentTarget.value)}
                />
              </div>
            ) : (
              <div className="field-group">
                <label htmlFor="rev-usage" className="field-label">
                  Usage
                </label>
                <textarea
                  id="rev-usage"
                  className="field admin-tpl-textarea"
                  value={usage}
                  onChange={(event) => setUsage(event.currentTarget.value)}
                />
              </div>
            )}
          </>
        )}
        {error ? (
          <p className="field-error" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </AdminDialog>
  );
}

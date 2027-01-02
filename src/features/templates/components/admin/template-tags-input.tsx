import { X } from "lucide-react";
import { useState } from "react";
import { TEMPLATE_LIMITS } from "~/features/templates/types/template";

export function TemplateTagsInput({
  id,
  tags,
  disabled,
  onChange,
}: {
  id: string;
  tags: string[];
  disabled?: boolean;
  onChange: (next: string[]) => void;
}) {
  const [draft, setDraft] = useState("");

  function commitTag(raw: string) {
    const clean = raw.trim().toLowerCase().slice(0, TEMPLATE_LIMITS.tagChars);
    if (!clean || tags.includes(clean) || tags.length >= TEMPLATE_LIMITS.tags) {
      setDraft("");
      return;
    }
    onChange([...tags, clean]);
    setDraft("");
  }

  return (
    <div className="admin-tpl-tags-box">
      {tags.map((tag) => (
        <span key={tag} className="admin-tpl-tag">
          {tag}
          {!disabled ? (
            <button
              type="button"
              aria-label={`Remove tag ${tag}`}
              onClick={() => onChange(tags.filter((item) => item !== tag))}
            >
              <X size={12} strokeWidth={2} aria-hidden="true" />
            </button>
          ) : null}
        </span>
      ))}
      <input
        id={id}
        type="text"
        className="admin-tpl-tags-input"
        value={draft}
        disabled={disabled || tags.length >= TEMPLATE_LIMITS.tags}
        placeholder={tags.length >= TEMPLATE_LIMITS.tags ? "Max 10 tags" : "Add tags…"}
        onChange={(event) => {
          const val = event.currentTarget.value;
          if (val.includes(",")) {
            const parts = val.split(",");
            for (let i = 0; i < parts.length - 1; i += 1) {
              commitTag(parts[i] ?? "");
            }
            setDraft(parts[parts.length - 1] ?? "");
          } else {
            setDraft(val);
          }
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            commitTag(draft);
          } else if (event.key === "Backspace" && !draft && tags.length > 0 && !disabled) {
            onChange(tags.slice(0, -1));
          }
        }}
        onBlur={() => {
          if (draft.trim()) commitTag(draft);
        }}
      />
    </div>
  );
}

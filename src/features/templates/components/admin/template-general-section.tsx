import { templateCategoryLabel } from "~/features/templates/components/labels";
import {
  TEMPLATE_CATEGORIES,
  TEMPLATE_LIMITS,
  type TemplateCategory,
} from "~/features/templates/types/template";
import type { TemplateEditorFormState } from "./template-editor-form";
import { TemplateTagsInput } from "./template-tags-input";

export function TemplateGeneralSection({
  form,
  slugLocked,
  disabled,
  showSlugHelper,
  fieldErrors,
  onChange,
}: {
  form: TemplateEditorFormState;
  slugLocked: boolean;
  disabled: boolean;
  showSlugHelper: boolean;
  fieldErrors: Partial<Record<keyof TemplateEditorFormState, string>>;
  onChange: <K extends keyof TemplateEditorFormState>(
    key: K,
    value: TemplateEditorFormState[K],
  ) => void;
}) {
  return (
    <section className="admin-tpl-form-section" aria-labelledby="tpl-general-heading">
      <h2 id="tpl-general-heading" className="admin-tpl-form-section__title">
        General information
      </h2>

      <div className="field-group">
        <label htmlFor="tpl-name" className="field-label">
          Name
        </label>
        <input
          id="tpl-name"
          type="text"
          className="field"
          disabled={disabled}
          maxLength={TEMPLATE_LIMITS.nameChars}
          value={form.name}
          placeholder="Template name"
          aria-invalid={Boolean(fieldErrors.name)}
          onChange={(event) => onChange("name", event.currentTarget.value)}
        />
        {fieldErrors.name ? <span className="field-error">{fieldErrors.name}</span> : null}
      </div>

      <div className="field-group">
        <label htmlFor="tpl-slug" className="field-label">
          Slug
        </label>
        <input
          id="tpl-slug"
          type="text"
          className="field field--mono"
          disabled={slugLocked}
          maxLength={TEMPLATE_LIMITS.slugChars}
          value={form.slug}
          placeholder="lowercase-slug"
          aria-invalid={Boolean(fieldErrors.slug)}
          onChange={(event) => onChange("slug", event.currentTarget.value)}
        />
        {fieldErrors.slug ? (
          <span className="field-error">{fieldErrors.slug}</span>
        ) : showSlugHelper ? (
          <span className="field-helper">
            Published addresses remain fixed to preserve existing links.
          </span>
        ) : null}
      </div>

      <div className="field-group">
        <label htmlFor="tpl-short-description" className="field-label">
          Short description
        </label>
        <textarea
          id="tpl-short-description"
          className="field admin-tpl-textarea"
          disabled={disabled}
          maxLength={TEMPLATE_LIMITS.shortDescriptionChars}
          value={form.shortDescription}
          placeholder="Concise summary shown in the Templates catalog."
          onChange={(event) => onChange("shortDescription", event.currentTarget.value)}
        />
      </div>

      <div className="field-group">
        <label htmlFor="tpl-description" className="field-label">
          Full description <span className="field-unit">(optional)</span>
        </label>
        <textarea
          id="tpl-description"
          className="field admin-tpl-textarea"
          disabled={disabled}
          maxLength={TEMPLATE_LIMITS.descriptionChars}
          value={form.description}
          placeholder="Additional details for the template detail page."
          onChange={(event) => onChange("description", event.currentTarget.value)}
        />
      </div>

      <div className="admin-tpl-form-row">
        <div className="field-group">
          <label htmlFor="tpl-category" className="field-label">
            Category
          </label>
          <select
            id="tpl-category"
            className="field"
            disabled={disabled}
            value={form.category}
            onChange={(event) => {
              const match = TEMPLATE_CATEGORIES.find((item) => item === event.currentTarget.value);
              onChange("category", (match ?? "") satisfies TemplateCategory | "");
            }}
          >
            <option value="">Select category</option>
            {TEMPLATE_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {templateCategoryLabel(category)}
              </option>
            ))}
          </select>
        </div>

        <div className="field-group">
          <label htmlFor="tpl-tags" className="field-label">
            Tags
          </label>
          <TemplateTagsInput
            id="tpl-tags"
            tags={form.tags}
            disabled={disabled}
            onChange={(tags) => onChange("tags", tags)}
          />
        </div>
      </div>
    </section>
  );
}

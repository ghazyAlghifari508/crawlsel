import type { TemplateRedistribution } from "~/features/templates/types/template";
import { COMMON_SPDX_LICENSES } from "./admin-template-utils";
import type { TemplateEditorFormState } from "./template-editor-form";

export function TemplateLicensingSection({
  form,
  disabled,
  fieldErrors,
  onChange,
}: {
  form: TemplateEditorFormState;
  disabled: boolean;
  fieldErrors: Partial<Record<keyof TemplateEditorFormState, string>>;
  onChange: <K extends keyof TemplateEditorFormState>(
    key: K,
    value: TemplateEditorFormState[K],
  ) => void;
}) {
  return (
    <section className="admin-tpl-form-section" aria-labelledby="tpl-licensing-heading">
      <h2 id="tpl-licensing-heading" className="admin-tpl-form-section__title">
        Licensing and attribution
      </h2>

      <div className="admin-tpl-form-row">
        <div className="field-group">
          <label htmlFor="tpl-original-url" className="field-label">
            Source website
          </label>
          <input
            id="tpl-original-url"
            type="url"
            className="field"
            disabled={disabled}
            value={form.originalUrl}
            placeholder="https://example.com"
            aria-invalid={Boolean(fieldErrors.originalUrl)}
            onChange={(event) => onChange("originalUrl", event.currentTarget.value)}
          />
          {fieldErrors.originalUrl ? (
            <span className="field-error">{fieldErrors.originalUrl}</span>
          ) : null}
        </div>

        <div className="field-group">
          <label htmlFor="tpl-license-id" className="field-label">
            License
          </label>
          <input
            id="tpl-license-id"
            type="text"
            list="tpl-spdx-licenses"
            className="field"
            disabled={disabled}
            maxLength={100}
            value={form.licenseId}
            placeholder="Select SPDX ID or enter LicenseRef-…"
            aria-invalid={Boolean(fieldErrors.licenseId)}
            onChange={(event) => onChange("licenseId", event.currentTarget.value)}
          />
          <datalist id="tpl-spdx-licenses">
            {COMMON_SPDX_LICENSES.map((id) => (
              <option key={id} value={id} />
            ))}
          </datalist>
          {fieldErrors.licenseId ? (
            <span className="field-error">{fieldErrors.licenseId}</span>
          ) : null}
        </div>
      </div>

      <div className="admin-tpl-form-row">
        <div className="field-group">
          <label htmlFor="tpl-author-name" className="field-label">
            Author / attribution
          </label>
          <input
            id="tpl-author-name"
            type="text"
            className="field"
            disabled={disabled}
            maxLength={120}
            value={form.authorName}
            placeholder="Creator or organization"
            onChange={(event) => onChange("authorName", event.currentTarget.value)}
          />
        </div>

        <div className="field-group">
          <label htmlFor="tpl-author-url" className="field-label">
            Author URL
          </label>
          <input
            id="tpl-author-url"
            type="url"
            className="field"
            disabled={disabled}
            value={form.authorUrl}
            placeholder="https://example.com"
            aria-invalid={Boolean(fieldErrors.authorUrl)}
            onChange={(event) => onChange("authorUrl", event.currentTarget.value)}
          />
          {fieldErrors.authorUrl ? (
            <span className="field-error">{fieldErrors.authorUrl}</span>
          ) : null}
        </div>
      </div>

      <div className="field-group">
        <label htmlFor="tpl-license-notes" className="field-label">
          License reference / notes
        </label>
        <textarea
          id="tpl-license-notes"
          className="field admin-tpl-textarea"
          disabled={disabled}
          maxLength={4_000}
          value={form.licenseNotes}
          placeholder="Applicable license reference, third-party font/image attribution, or notes."
          onChange={(event) => onChange("licenseNotes", event.currentTarget.value)}
        />
      </div>

      <div className="field-group">
        <label htmlFor="tpl-redistribution-status" className="field-label">
          Redistribution status
        </label>
        <select
          id="tpl-redistribution-status"
          className="field"
          disabled={disabled}
          value={form.redistribution}
          onChange={(event) => {
            const val = event.currentTarget.value;
            if (val === "unverified" || val === "permitted" || val === "prohibited") {
              onChange("redistribution", val satisfies TemplateRedistribution);
            }
          }}
        >
          <option value="unverified">Unverified</option>
          <option value="permitted">Permitted</option>
          <option value="prohibited">Prohibited</option>
        </select>
      </div>

      <div className="field-group">
        <label htmlFor="tpl-redistribution-note" className="field-label">
          Redistribution authorization <span className="field-unit">(internal evidence)</span>
        </label>
        <textarea
          id="tpl-redistribution-note"
          className="field admin-tpl-textarea"
          disabled={disabled}
          maxLength={2_000}
          value={form.redistributionNote}
          placeholder="Document the permission record or license evidence covering all supplied resources. Never shown publicly."
          onChange={(event) => onChange("redistributionNote", event.currentTarget.value)}
        />
      </div>

      <label className="toggle-field">
        <span>
          I confirm that Crawlsel is authorized to redistribute the supplied resources under the
          stated license or permission.
        </span>
        <input
          type="checkbox"
          disabled={disabled}
          checked={form.redistribution === "permitted"}
          onChange={(event) =>
            onChange("redistribution", event.currentTarget.checked ? "permitted" : "unverified")
          }
        />
      </label>
    </section>
  );
}

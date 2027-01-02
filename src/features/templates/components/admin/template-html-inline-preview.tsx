import { DesktopIcon, DeviceMobileIcon, DeviceTabletIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  type TemplateDevice,
  TemplatePreviewFrame,
} from "~/features/templates/components/detail/template-preview-frame";
import type { AdminTemplateArtifact } from "~/features/templates/types/admin";

const PREVIEW_DEVICES: ReadonlyArray<{ device: TemplateDevice; Icon: typeof DesktopIcon }> = [
  { device: "Desktop", Icon: DesktopIcon },
  { device: "Tablet", Icon: DeviceTabletIcon },
  { device: "Mobile", Icon: DeviceMobileIcon },
];

export function TemplateHtmlInlinePreview({
  templateId,
  slug,
  previewArtifact,
}: {
  templateId: string | null;
  slug: string | null;
  previewArtifact: AdminTemplateArtifact;
}) {
  const [device, setDevice] = useState<TemplateDevice>("Desktop");
  const [previewDoc, setPreviewDoc] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!slug) return;
    const controller = new AbortController();
    setLoading(true);
    setPreviewError(null);
    fetch(
      `/api/templates/${encodeURIComponent(slug)}/preview?v=${encodeURIComponent(previewArtifact.id)}`,
      { credentials: "same-origin", signal: controller.signal },
    )
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.text();
      })
      .then((html) => {
        setPreviewDoc(html);
        setLoading(false);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setPreviewDoc(null);
        setPreviewError("Could not prepare isolated preview.");
        setLoading(false);
      });
    return () => controller.abort();
  }, [slug, previewArtifact.id]);

  return (
    <div className="admin-tpl-inline-preview">
      <div className="admin-tpl-inline-preview__toolbar">
        <fieldset className="admin-tpl-device-bar" aria-label="Preview viewport">
          {PREVIEW_DEVICES.map(({ device: option, Icon }) => (
            <button
              key={option}
              type="button"
              className={
                device === option
                  ? "admin-tpl-type-tab admin-tpl-type-tab--active"
                  : "admin-tpl-type-tab"
              }
              aria-pressed={device === option}
              onClick={() => setDevice(option)}
            >
              <Icon size={15} aria-hidden="true" /> {option}
            </button>
          ))}
        </fieldset>
        {templateId ? (
          <Link
            to="/admin/templates/$templateId/preview"
            params={{ templateId }}
            className="button-secondary button--small"
          >
            Open full preview
          </Link>
        ) : null}
      </div>

      <div className="admin-tpl-inline-preview__frame">
        {loading ? (
          <div className="tpl-html-preview-state" role="status">
            <p>Preparing isolated preview…</p>
          </div>
        ) : previewError ? (
          <div className="tpl-html-preview-state" role="alert">
            <p>{previewError}</p>
          </div>
        ) : previewDoc !== null ? (
          <TemplatePreviewFrame
            html={previewDoc}
            title={`${slug ?? "HTML"} sandboxed preview`}
            device={device}
          />
        ) : null}
      </div>
    </div>
  );
}

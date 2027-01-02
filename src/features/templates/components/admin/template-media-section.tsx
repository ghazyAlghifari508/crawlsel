import { ImageIcon, LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { AdminTemplateArtifact } from "~/features/templates/types/admin";
import { formatByteSize } from "./admin-template-utils";
import { TemplateUploadDropzone } from "./template-upload-dropzone";

export function TemplateMediaSection({
  slug,
  thumbnail,
  favicon,
  pendingThumbnail,
  pendingFavicon,
  thumbnailAlt,
  disabled,
  busyKind,
  onUpload,
  onRemove,
  onAltChange,
}: {
  slug: string | null;
  thumbnail: AdminTemplateArtifact | null;
  favicon: AdminTemplateArtifact | null;
  pendingThumbnail: File | null;
  pendingFavicon: File | null;
  thumbnailAlt: string;
  disabled: boolean;
  busyKind: string | null;
  onUpload: (kind: "thumbnail" | "favicon", file: File) => void;
  onRemove: (kind: "thumbnail" | "favicon") => void;
  onAltChange: (value: string) => void;
}) {
  const replaceThumbRef = useRef<HTMLInputElement>(null);
  const replaceFavRef = useRef<HTMLInputElement>(null);
  const [localThumbUrl, setLocalThumbUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!pendingThumbnail) {
      setLocalThumbUrl(null);
      return;
    }
    const url = URL.createObjectURL(pendingThumbnail);
    setLocalThumbUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [pendingThumbnail]);

  const savedThumbUrl =
    thumbnail && slug
      ? `/api/templates/${encodeURIComponent(slug)}/thumbnail?v=${encodeURIComponent(thumbnail.id)}`
      : null;
  const previewSrc = localThumbUrl ?? savedThumbUrl;

  return (
    <div className="admin-tpl-upload-group">
      <div className="field-group">
        <span className="field-label">Screenshot</span>
        <input
          ref={replaceThumbRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/avif"
          disabled={disabled}
          className="visually-hidden"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            if (file) onUpload("thumbnail", file);
            event.currentTarget.value = "";
          }}
        />
        {busyKind === "thumbnail" ? (
          <div className="admin-tpl-resource-card" role="status">
            <p className="admin-tpl-resource-card__state">
              <LoaderCircle size={15} className="spin" aria-hidden="true" />
              Validating and uploading screenshot…
            </p>
          </div>
        ) : previewSrc ? (
          <div className="admin-tpl-resource-card">
            <div className="admin-tpl-shot-preview">
              <img src={previewSrc} alt={thumbnailAlt || "Template screenshot preview"} />
            </div>
            <div className="admin-tpl-shot-meta">
              <span>
                {pendingThumbnail
                  ? `${pendingThumbnail.name} · ${formatByteSize(pendingThumbnail.size)} (saves with draft)`
                  : thumbnail
                    ? `${thumbnail.contentType.replace("image/", "").toUpperCase()}${
                        thumbnail.width && thumbnail.height
                          ? ` · ${thumbnail.width} × ${thumbnail.height} px`
                          : ""
                      } · ${formatByteSize(thumbnail.byteLength)}`
                    : ""}
              </span>
              {!disabled ? (
                <div className="admin-tpl-resource-card__actions">
                  <button
                    type="button"
                    className="button-secondary button--small"
                    onClick={() => replaceThumbRef.current?.click()}
                  >
                    Replace
                  </button>
                  <button
                    type="button"
                    className="button-ghost button--small"
                    onClick={() => onRemove("thumbnail")}
                  >
                    Remove
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        ) : (
          <TemplateUploadDropzone
            label="Upload website screenshot"
            hint="PNG, JPEG, WebP, or AVIF · max 2 MB"
            accept="image/png,image/jpeg,image/webp,image/avif"
            disabled={disabled}
            onSelectFile={(file) => onUpload("thumbnail", file)}
          />
        )}
      </div>

      <div className="field-group">
        <label htmlFor="tpl-thumbnail-alt" className="field-label">
          Screenshot alt text
        </label>
        <input
          id="tpl-thumbnail-alt"
          type="text"
          className="field"
          maxLength={200}
          disabled={disabled}
          value={thumbnailAlt}
          placeholder="Concise description of the template screenshot"
          onChange={(event) => onAltChange(event.currentTarget.value)}
        />
      </div>

      <div className="field-group">
        <span className="field-label">
          Favicon <span className="field-unit">(optional)</span>
        </span>
        <input
          ref={replaceFavRef}
          type="file"
          accept="image/png,image/x-icon,image/webp"
          disabled={disabled}
          className="visually-hidden"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            if (file) onUpload("favicon", file);
            event.currentTarget.value = "";
          }}
        />
        {busyKind === "favicon" ? (
          <div className="admin-tpl-resource-card" role="status">
            <p className="admin-tpl-resource-card__state">
              <LoaderCircle size={15} className="spin" aria-hidden="true" />
              Uploading favicon…
            </p>
          </div>
        ) : pendingFavicon || favicon ? (
          <div className="admin-tpl-resource-card">
            <div className="admin-tpl-resource-card__head">
              <ImageIcon
                size={16}
                strokeWidth={1.75}
                className="admin-tpl-resource-card__icon"
                aria-hidden="true"
              />
              <div className="admin-tpl-resource-card__copy">
                <span className="admin-tpl-resource-card__name">
                  {pendingFavicon ? pendingFavicon.name : `Favicon (v${favicon?.version})`}
                </span>
                <span className="admin-tpl-resource-card__meta">
                  {pendingFavicon
                    ? `${formatByteSize(pendingFavicon.size)} · saves with draft`
                    : favicon
                      ? `${favicon.contentType} · ${formatByteSize(favicon.byteLength)}`
                      : ""}
                </span>
              </div>
            </div>
            {!disabled ? (
              <div className="admin-tpl-resource-card__actions">
                <button
                  type="button"
                  className="button-secondary button--small"
                  onClick={() => replaceFavRef.current?.click()}
                >
                  Replace
                </button>
                <button
                  type="button"
                  className="button-ghost button--small"
                  onClick={() => onRemove("favicon")}
                >
                  Remove
                </button>
              </div>
            ) : null}
          </div>
        ) : (
          <TemplateUploadDropzone
            label="Upload favicon"
            hint="PNG, ICO, or WebP · max 256 KB"
            accept="image/png,image/x-icon,image/webp"
            disabled={disabled}
            onSelectFile={(file) => onUpload("favicon", file)}
          />
        )}
      </div>
    </div>
  );
}

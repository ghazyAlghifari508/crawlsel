import { Upload } from "lucide-react";
import { useId, useRef, useState } from "react";

export function TemplateUploadDropzone({
  label,
  hint,
  accept,
  disabled,
  onSelectFile,
}: {
  label: string;
  hint: string;
  accept: string;
  disabled?: boolean;
  onSelectFile: (file: File) => void;
}) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);

  function pick(file: File | undefined) {
    if (!file || disabled) return;
    onSelectFile(file);
  }

  return (
    <section
      aria-label={label}
      className="admin-tpl-dropzone"
      data-drag-active={dragActive ? "true" : undefined}
      data-disabled={disabled ? "true" : undefined}
      onDragOver={(event) => {
        event.preventDefault();
        if (!disabled) setDragActive(true);
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragActive(false);
        pick(event.dataTransfer.files[0]);
      }}
    >
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept={accept}
        disabled={disabled}
        className="visually-hidden"
        onChange={(event) => {
          pick(event.currentTarget.files?.[0]);
          event.currentTarget.value = "";
        }}
      />
      <Upload
        size={20}
        strokeWidth={1.75}
        className="admin-tpl-dropzone__icon"
        aria-hidden="true"
      />
      <p className="admin-tpl-dropzone__title">{label}</p>
      <button
        type="button"
        className="button-secondary button--small"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
      >
        Browse file
      </button>
      <p className="admin-tpl-dropzone__hint">{hint}</p>
    </section>
  );
}

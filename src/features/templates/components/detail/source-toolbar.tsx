import {
  CaretDownIcon,
  CaretUpIcon,
  CheckIcon,
  CopyIcon,
  DownloadSimpleIcon,
  FileTextIcon,
} from "@phosphor-icons/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Menu, type MenuItem } from "~/components/ui/knowns/menu";
import { Tooltip } from "~/components/ui/knowns/tooltip";
import { templatesCopy } from "~/config/copy-templates";
import { copyText, downloadBlobFile } from "~/lib/clipboard";
import { buildTemplateCopyPrompt } from "./prompt";

export type CopyMode = "design_md" | "prompt";

export interface SourceToolbarProps {
  templateName: string;
  fileName: string;
  /** Complete original DESIGN.md, or null when only the downloadable artifact exists. */
  markdown: string | null;
  downloadUrl: string | null;
  kind?: "html";
  promptOverride?: string;
  readOriginal?: () => Promise<string | null>;
  downloadable?: { url: string; fileName: string; label: string };
}

interface ToolbarState {
  mode: CopyMode;
  copied: boolean;
  busy: boolean;
  error: string | null;
  status: string | null;
}

/**
 * Source toolbar: file identity, a split copy button (primary action plus a
 * mode dropdown), and an icon-only download button. State resets whenever the
 * detail switches to a different template (caller keys the component by slug).
 */
export function TemplateSourceToolbar({
  templateName,
  fileName,
  markdown,
  downloadUrl,
  kind,
  promptOverride,
  readOriginal,
  downloadable,
}: SourceToolbarProps) {
  const labels = templatesCopy.detail;
  const sourceLabel = kind === "html" ? "Copy HTML" : labels.copyDesign;
  const downloadLabel = downloadable?.label ?? labels.download;
  const resourceUrl = downloadable?.url ?? downloadUrl;
  const [state, setState] = useState<ToolbarState>({
    mode: "design_md",
    copied: false,
    busy: false,
    error: null,
    status: null,
  });
  const [menuOpen, setMenuOpen] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      clearTimeout(copiedTimer.current ?? undefined);
    },
    [],
  );

  const prompt = useMemo(
    () => promptOverride ?? buildTemplateCopyPrompt({ templateName, fileName, designMd: markdown }),
    [templateName, fileName, markdown, promptOverride],
  );

  const primaryLabel = state.mode === "design_md" ? sourceLabel : labels.copyPrompt;
  const buttonLabel = state.copied ? labels.copied : primaryLabel;
  const canCopy =
    state.mode === "prompt"
      ? true
      : markdown !== null && markdown.length > 0
        ? true
        : downloadUrl !== null;
  const canDownload = resourceUrl !== null;

  /** A source above the inline limit is fetched whole, never copied truncated. */
  async function readSource(): Promise<string | null> {
    if (readOriginal) return readOriginal();
    if (markdown !== null) return markdown;
    if (!downloadUrl) return null;
    try {
      const response = await fetch(downloadUrl, { credentials: "same-origin" });
      return response.ok ? await response.text() : null;
    } catch {
      return null;
    }
  }

  async function handleCopy() {
    if (!canCopy || state.busy) return;
    setState((current) => ({ ...current, busy: true, error: null, status: null }));
    let value = state.mode === "prompt" ? prompt : null;
    if (value === null) value = await readSource();
    const ok = value !== null && (await copyText(value));
    clearTimeout(copiedTimer.current ?? undefined);
    if (!ok) {
      setState((current) => ({
        ...current,
        busy: false,
        copied: false,
        error: labels.copyFailed,
      }));
      return;
    }
    setState((current) => ({
      ...current,
      busy: false,
      copied: true,
      error: null,
      status: labels.copied,
    }));
    copiedTimer.current = setTimeout(() => {
      setState((current) => ({ ...current, copied: false, status: null }));
    }, 2000);
  }

  async function handleDownload() {
    if (!canDownload || state.busy) return;
    setState((current) => ({ ...current, busy: true, error: null, status: null }));
    try {
      const response = await fetch(resourceUrl, { credentials: "same-origin" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      downloadBlobFile(downloadable?.fileName ?? fileName, blob);
      setState((current) => ({ ...current, busy: false }));
    } catch {
      setState((current) => ({
        ...current,
        busy: false,
        error: labels.downloadFailed,
      }));
    }
  }

  function selectMode(mode: CopyMode) {
    setState((current) => ({ ...current, mode, copied: false, error: null, status: null }));
    setMenuOpen(false);
  }

  const items: MenuItem[] = [
    {
      id: "design_md",
      label: sourceLabel,
      icon: <FileTextIcon size={15} aria-hidden="true" />,
      kind: "radio",
      checked: state.mode === "design_md",
    },
    {
      id: "prompt",
      label: labels.copyPrompt,
      icon: <CopyIcon size={15} aria-hidden="true" />,
      kind: "radio",
      checked: state.mode === "prompt",
    },
  ];

  const chevron = (
    <button
      type="button"
      className="tpl-split-btn__chevron"
      aria-label={labels.copyModeLabel}
      disabled={state.busy}
    >
      {menuOpen ? (
        <CaretUpIcon size={13} weight="bold" aria-hidden="true" />
      ) : (
        <CaretDownIcon size={13} weight="bold" aria-hidden="true" />
      )}
    </button>
  );

  return (
    <div
      className={kind === "html" ? "tpl-html-actions" : "tpl-source-toolbar"}
      role="toolbar"
      aria-label={kind === "html" ? "HTML actions" : labels.sourceToolbarLabel}
    >
      {kind !== "html" && (
        <div className="tpl-source-toolbar__identity">
          <FileTextIcon size={15} weight="regular" aria-hidden="true" />
          <span className="tpl-source-toolbar__file">{labels.sourceTab}</span>
        </div>
      )}

      <div className="tpl-source-toolbar__actions">
        <div className="tpl-split-btn">
          <Tooltip content={buttonLabel} side="bottom" disabled={menuOpen}>
            <button
              type="button"
              className="tpl-split-btn__primary"
              onClick={() => void handleCopy()}
              disabled={!canCopy || state.busy}
              aria-label={buttonLabel}
            >
              {state.copied ? (
                <CheckIcon size={15} weight="bold" aria-hidden="true" />
              ) : (
                <CopyIcon size={15} weight="regular" aria-hidden="true" />
              )}
              <span>{buttonLabel}</span>
            </button>
          </Tooltip>
          <Menu
            aria-label={labels.copyModeLabel}
            trigger={chevron}
            items={items}
            open={menuOpen}
            onOpenChange={setMenuOpen}
            side="bottom"
            align="end"
            width={220}
            onSelect={(item) => {
              if (item.id === "design_md" || item.id === "prompt") selectMode(item.id);
            }}
          />
        </div>

        <Tooltip content={downloadLabel} side="bottom">
          <button
            type="button"
            className={kind === "html" ? "button-secondary tpl-html-download" : "tpl-icon-btn"}
            onClick={() => void handleDownload()}
            disabled={!canDownload || state.busy}
            aria-label={downloadLabel}
          >
            <DownloadSimpleIcon size={16} weight="regular" aria-hidden="true" />
            {kind === "html" && <span>{downloadLabel}</span>}
          </button>
        </Tooltip>
      </div>

      {state.error ? (
        <p className="tpl-source-toolbar__error" role="alert">
          {state.error}
        </p>
      ) : null}
      <output className="visually-hidden" aria-live="polite">
        {state.status ?? ""}
      </output>
    </div>
  );
}

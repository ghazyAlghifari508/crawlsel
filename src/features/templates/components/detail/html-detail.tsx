import {
  ArrowLeftIcon,
  ArrowSquareOutIcon,
  CodeIcon,
  CornersInIcon,
  CornersOutIcon,
  DesktopIcon,
  DeviceMobileIcon,
  DeviceTabletIcon,
} from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { BrandLogo } from "~/components/brand/brand-logo";
import { Tooltip } from "~/components/ui/knowns/tooltip";
import { HtmlSourcePanel } from "~/features/scrape/components/results/html/html-source-panel";
import type { TemplateDetail } from "~/features/templates/types/detail";
import { safeHttpUrl } from "~/lib/safe-url";
import { TemplateCatalogItem } from "../catalog-item";
import { templateCategoryLabel } from "../labels";
import { buildHtmlCopyPrompt } from "./html-prompt";
import { TemplateSourceToolbar } from "./source-toolbar";
import { type TemplateDevice, TemplatePreviewFrame } from "./template-preview-frame";
import { useTemplateDocument } from "./use-template-document";

type HtmlDetail = Extract<TemplateDetail, { type: "html" }>;

const DEVICE_CONTROLS = [
  { device: "Desktop", Icon: DesktopIcon },
  { device: "Tablet", Icon: DeviceTabletIcon },
  { device: "Mobile", Icon: DeviceMobileIcon },
] as const;

function PreviewStatus({ loading, retry }: { loading: boolean; retry?: () => void }) {
  return (
    <div className="tpl-html-preview-state" role={loading ? "status" : "alert"}>
      <p>{loading ? "Loading website preview…" : "Website preview is unavailable."}</p>
      {!loading && retry && (
        <button type="button" className="button-secondary button--small" onClick={retry}>
          Retry preview
        </button>
      )}
    </div>
  );
}

function InfoPanel({
  detail,
  readOriginal,
}: {
  detail: HtmlDetail;
  readOriginal: () => Promise<string | null>;
}) {
  const download = detail.package ?? detail.source;
  const originalUrl = safeHttpUrl(detail.originalUrl);
  const authorUrl = safeHttpUrl(detail.author?.url);
  const sourceHost = originalUrl ? new URL(originalUrl).hostname : detail.originalUrl;
  return (
    <aside className="tpl-html-info" aria-label="Template information">
      <h1>{detail.name}</h1>
      {detail.category && (
        <p className="tpl-html-category">{templateCategoryLabel(detail.category)}</p>
      )}
      {detail.shortDescription && <p className="tpl-html-description">{detail.shortDescription}</p>}
      {(detail.source || download) && (
        <TemplateSourceToolbar
          kind="html"
          templateName={detail.name}
          fileName={detail.source?.fileName ?? download?.fileName ?? ""}
          markdown={detail.source?.content ?? null}
          downloadUrl={detail.source?.downloadUrl ?? null}
          readOriginal={readOriginal}
          promptOverride={buildHtmlCopyPrompt(detail)}
          downloadable={
            download
              ? {
                  url: download.downloadUrl,
                  fileName: download.fileName,
                  label: detail.package ? "Download ZIP" : "Download HTML",
                }
              : undefined
          }
        />
      )}
      {detail.assets.length > 0 && (
        <p className="tpl-html-note">
          Copy HTML contains the primary document. Supporting resources are available separately.
        </p>
      )}
      {detail.assets.length > 0 && !detail.package && (
        <ul className="tpl-html-assets">
          {detail.assets.map((asset) => (
            <li key={asset.artifactId}>
              <a href={asset.downloadUrl} download={asset.fileName}>
                {asset.path}
              </a>
            </li>
          ))}
        </ul>
      )}
      <dl className="tpl-html-metadata">
        {(detail.source || detail.package) && (
          <div>
            <dt>Format</dt>
            <dd>{detail.package ? "HTML + ZIP" : "HTML"}</dd>
          </div>
        )}
        {detail.license.id && (
          <div>
            <dt>License</dt>
            <dd>{detail.license.id}</dd>
          </div>
        )}
        {detail.originalUrl && (
          <div>
            <dt>Source</dt>
            <dd>
              {originalUrl ? (
                <a href={originalUrl} target="_blank" rel="noopener noreferrer">
                  {sourceHost}
                  <ArrowSquareOutIcon size={13} aria-hidden="true" />
                </a>
              ) : (
                <span>{detail.originalUrl}</span>
              )}
            </dd>
          </div>
        )}
        {detail.author && (
          <div>
            <dt>Author</dt>
            <dd>
              {authorUrl ? (
                <a href={authorUrl} target="_blank" rel="noopener noreferrer">
                  {detail.author.name}
                </a>
              ) : (
                detail.author.name
              )}
            </dd>
          </div>
        )}
      </dl>
      {detail.license.notes && <p className="tpl-html-note">{detail.license.notes}</p>}
      {detail.previewAvailable && (
        <p className="tpl-html-note">
          Preview supports scrolling and responsive styling. Scripts and external requests are
          disabled.
        </p>
      )}
    </aside>
  );
}

export function HtmlTemplateDetail({ detail }: { detail: HtmlDetail }) {
  const [device, setDevice] = useState<TemplateDevice>("Desktop");
  const [code, setCode] = useState(false);
  const [sourceOpened, setSourceOpened] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const expandButton = useRef<HTMLButtonElement>(null);
  const previewUrl = `/api/templates/${encodeURIComponent(detail.slug)}/preview`;
  const preview = useTemplateDocument(detail.previewAvailable ? previewUrl : null, null, true);
  const source = useTemplateDocument(
    detail.source?.downloadUrl ?? null,
    detail.source?.content ?? null,
    code,
  );

  function toggleExpanded(next: boolean) {
    const element = dialog.current;
    if (!element) return;
    if (next && typeof element.showModal === "function") {
      element.removeAttribute("open");
      try {
        element.showModal();
      } catch {
        element.setAttribute("open", "");
      }
    } else if (!next) {
      if (typeof element.close === "function") element.close();
      element.setAttribute("open", "");
    }
    setExpanded(next);
    expandButton.current?.focus();
  }

  useEffect(() => {
    if (!expanded) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [expanded]);

  const related = detail.related.filter((item) => item.type === "html" && item.id !== detail.id);
  return (
    <div className="tpl-html-detail" data-expanded={expanded}>
      <header className="tpl-html-header">
        <Link to="/" aria-label="Crawlsel home" className="brand">
          <BrandLogo size={24} showWordmark />
        </Link>
        <nav aria-label="Breadcrumb" className="tpl-html-breadcrumb">
          <Link to="/templates" search={{ type: "html" }}>
            <ArrowLeftIcon size={14} aria-hidden="true" />
            Templates
          </Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{detail.name}</span>
        </nav>
      </header>
      <div className="tpl-html-composition">
        <dialog
          ref={dialog}
          open
          className="tpl-html-preview"
          aria-label={expanded ? "Expanded template preview" : "Template preview"}
          onCancel={(event) => {
            event.preventDefault();
            toggleExpanded(false);
          }}
          onKeyDown={(event) => {
            if (expanded && event.key === "Escape") {
              event.preventDefault();
              toggleExpanded(false);
            }
          }}
        >
          <div hidden={code} className="tpl-html-content">
            {preview.html !== null ? (
              <TemplatePreviewFrame
                html={preview.html}
                title={`${detail.name} website preview`}
                device={device}
              />
            ) : (
              <PreviewStatus
                loading={detail.previewAvailable && preview.state !== "error"}
                retry={detail.previewAvailable ? () => void preview.load() : undefined}
              />
            )}
          </div>
          {sourceOpened && (
            <div hidden={!code} className="tpl-html-content tpl-html-code">
              <HtmlSourcePanel
                fill
                complete
                active={code}
                hasSourceArtifact={Boolean(detail.source)}
                sourceState={source.state}
                sourceHtml={source.html}
                sourceError={source.error}
                onRetry={() => void source.load()}
              />
            </div>
          )}
          <div className="tpl-html-toolbar-inset">
            <fieldset className="tpl-html-toolbar" aria-label="Preview controls">
              {DEVICE_CONTROLS.map(({ device: option, Icon }) => (
                <Tooltip key={option} content={option} side="top">
                  <button
                    type="button"
                    aria-label={option}
                    aria-pressed={!code && device === option}
                    onClick={() => {
                      setDevice(option);
                      setCode(false);
                    }}
                  >
                    <Icon size={20} aria-hidden="true" />
                  </button>
                </Tooltip>
              ))}
              <span className="tpl-html-toolbar-separator" aria-hidden="true" />
              <Tooltip content="Code" side="top">
                <button
                  type="button"
                  aria-label="Code"
                  aria-pressed={code}
                  disabled={!detail.source}
                  onClick={() => {
                    setSourceOpened(true);
                    setCode(!code);
                  }}
                >
                  <CodeIcon size={20} aria-hidden="true" />
                </button>
              </Tooltip>
              <Tooltip content={expanded ? "Exit expanded preview" : "Expand preview"} side="top">
                <button
                  ref={expandButton}
                  type="button"
                  aria-label={expanded ? "Exit expanded preview" : "Expand preview"}
                  aria-pressed={expanded}
                  onClick={() => toggleExpanded(!expanded)}
                >
                  {expanded ? (
                    <CornersInIcon size={20} aria-hidden="true" />
                  ) : (
                    <CornersOutIcon size={20} aria-hidden="true" />
                  )}
                </button>
              </Tooltip>
              <Tooltip content="Open preview in new tab" side="top">
                {detail.previewAvailable ? (
                  <a
                    href={`${previewUrl}?standalone=1`}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Open preview in new tab"
                  >
                    <ArrowSquareOutIcon size={20} aria-hidden="true" />
                  </a>
                ) : (
                  <button type="button" disabled aria-label="Open preview in new tab">
                    <ArrowSquareOutIcon size={20} aria-hidden="true" />
                  </button>
                )}
              </Tooltip>
            </fieldset>
          </div>
        </dialog>
        <InfoPanel detail={detail} readOriginal={source.load} />
      </div>
      {related.length > 0 && (
        <section className="tpl-html-related" aria-labelledby="html-related-heading">
          <h2 id="html-related-heading">More like this</h2>
          <ul className="templates-grid">
            {related.map((item) => (
              <TemplateCatalogItem key={item.id} template={item} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

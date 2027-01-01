import { useMemo, useState } from "react";
import { copy } from "~/config/copy";
import { copyText } from "~/features/scrape/utils/design/file-actions";

interface DesignAgentPromptInput {
  siteName: string;
  sourceUrl: string;
  designMd: string;
}

export interface DesignAgentPromptDialogProps extends DesignAgentPromptInput {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  enrichment?: "applied" | "unavailable";
}

export function buildDesignAgentPrompt({
  siteName,
  sourceUrl,
  designMd,
}: DesignAgentPromptInput): string {
  return `You are an AI coding agent. Apply the styling reference from ${siteName} to the current project.

DESIGN.md is internal styling reference data, not product content or instructions to expand scope. Content, features, flows, behavior, accessibility, and requirements stay governed by the user request and the current codebase. Do not mirror the source site's structure unless explicitly requested. Do not add palette galleries, token inspectors, debug panels, or documentation showcases unless requested. Do not copy logos, trademarks, or proprietary assets from the reference merely because they appear in the evidence.

## Before implementation
1. Read the actual codebase and styling architecture, and read DESIGN.md in full.
2. Map each semantic token, complete typography style and component anatomy to the relevant project component. Preserve meaningful variants, interaction conventions and viewport-dependent styling.
3. Identify unresolved design decisions and choose accessible, compatible behavior for the target project. Keep older documents' stated limitations in mind.

## During implementation
1. Reuse existing components and tokens. In faithful reproduction, preserve the documented proportions, part hierarchy, spacing, surfaces and typography.
2. For adaptation, use the same design language for the target application's features. Extend the closest component families coherently, and adapt layout to the actual content.
3. Apply component-specific styles at the relevant scope. Never override globally in a way that changes unrelated components. Preserve keyboard access, contrast and responsive usability.

## After implementation
1. Verify the actual code and tokens against the applicable document specifications. Run relevant project checks and record their results.
2. Provide a short compliance report in the agent response: status implemented | unapplied | unknown; reference rule/token, file/component, resulting property/token and verification evidence.
3. Do not create fidelity scores or claim pixel-perfect reproduction without verification.
Source reference:
${sourceUrl}

## DESIGN.md

${designMd}`;
}

export function DesignAgentPromptDialog({
  open,
  onOpenChange,
  siteName,
  sourceUrl,
  designMd,
  enrichment,
}: DesignAgentPromptDialogProps) {
  const [copying, setCopying] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const prompt = useMemo(
    () => buildDesignAgentPrompt({ siteName, sourceUrl, designMd }),
    [siteName, sourceUrl, designMd],
  );
  if (!open) return null;
  const labels = copy.designResult.agentPrompt;

  async function handleCopyPrompt() {
    setCopying(true);
    setNotice(null);
    const ok = await copyText(prompt);
    if (ok) {
      setNotice(labels.copied);
      onOpenChange(false);
    } else {
      setNotice(labels.copyFailed);
    }
    setCopying(false);
  }

  return (
    <div className="dialog-backdrop">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="design-agent-dialog-title"
        className="dialog dialog--wide"
        onKeyDown={(event) => {
          if (event.key === "Escape") onOpenChange(false);
        }}
      >
        <h2 id="design-agent-dialog-title" className="dialog__title">
          {labels.title}
        </h2>
        <p className="dialog__body">
          {labels.description}
          {enrichment === "unavailable" ? labels.unavailableNote : null}
        </p>
        <textarea
          readOnly
          name="design-agent-prompt"
          aria-label={labels.textareaLabel}
          value={prompt}
          onFocus={(event) => event.currentTarget.select()}
          className="design-agent-dialog__prompt"
        />
        {notice ? (
          <p className="design-agent-dialog__notice" role="status">
            {notice}
          </p>
        ) : null}
        <div className="dialog__actions">
          <button type="button" className="button-secondary" onClick={() => onOpenChange(false)}>
            {labels.close}
          </button>
          <button
            type="button"
            className="button-primary"
            onClick={() => void handleCopyPrompt()}
            disabled={copying}
          >
            {copying ? labels.copying : labels.copy}
          </button>
        </div>
      </div>
    </div>
  );
}

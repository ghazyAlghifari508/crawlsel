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
1. Read the actual codebase and styling architecture; read DESIGN.md in full, including its limitations.
2. Map applicable rules to project components and existing styling files/tokens: component role -> reference property/token -> evidence/confidence -> state/viewport scope. Separate observed measurements from inferred roles; inferred is not observed.
3. Record unknown values, measurement conflicts, and legacy documents without component recipes. Do not invent values, variants, hover states, mobile layouts, or unverified fonts. Do not pick a radius from a global list without evidence-backed component mapping. If unresolved, keep the project's current style as a local decision and report the limitation.
4. Preserve confidence labels and capture limitations. A fallback document without AI enrichment is not a complete synthesis; unstated enrichment remains unknown, not assumed successful.

## During implementation
1. Reuse existing components/tokens with small, maintainable styling changes rather than a full rewrite. Apply colours by semantic role, supported typography, and radius/border/spacing per component.
2. Applicable observed values outrank conflicting project defaults only for the matched component/property and state/viewport scope in the mapping. Use variants or scoped overrides when a primitive is shared; never override globally in a way that changes other components. Do not equate button, card, and input radius or invent primary/secondary hierarchy without evidence.
3. Preserve product structure and content; do not render the reference document as part of the page. Do not extend rules to unobserved components or states.

## After implementation
1. Verify actual code/tokens against the DESIGN.md mapping: primary/secondary buttons, inputs, cards, navigation, typography, colours, radius/border, and spacing/layout where applicable. Ensure there are no conflicting styles or unrequested design-documentation sections; run relevant project checks and state which checks were not run.
2. Provide a short compliance report in the agent response, not new UI: status implemented | unapplied | unknown; reference rule/token -> file/component and actual property/token -> verification evidence or reason not applied/unknown. Note irrelevant components as unapplied with reasons; never mark implemented without evidence.
3. Do not create fidelity scores or 1:1 reproduction claims from limited evidence. State capture scope, conflicts, and limitations that still depend on visual verification.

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

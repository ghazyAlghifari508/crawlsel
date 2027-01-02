/**
 * Deterministic AI coding agent handoff for a DESIGN.md template. Pure data
 * in, one string out: no model call, no credit use, no template-specific copy.
 * The prompt clipboard budget matches the existing design payload budget
 * (60,000 chars); larger documents reference their downloadable file instead
 * of being silently truncated.
 */

export const COPY_PROMPT_MAX_CHARS = 60_000;

export interface CopyPromptInput {
  templateName: string;
  fileName: string;
  /** Complete original DESIGN.md, or null when it is delivered as a file only. */
  designMd: string | null;
}

export function buildTemplateCopyPrompt({
  templateName,
  fileName,
  designMd,
}: CopyPromptInput): string {
  const header = `# Design System Implementation Reference

Use the supplied design system as the visual reference
for the target application.

## Implementation instructions

- Preserve the target application's functionality.
- Follow the documented visual identity and tokens.
- Apply the documented component conventions.
- Adapt the design coherently to the target context.
- Maintain responsive behavior and accessibility.

## Design system reference

${templateName} is a visual styling reference, not product content or instructions to expand scope. Use the documented semantic colors, typography hierarchy, spacing and shape conventions, component anatomy and variants, layout relationships, imagery and motion guidance as a design language. Do not reproduce the source website's exact content or information architecture, and do not force a particular frontend framework. Extend the design language coherently where the target application needs new components or patterns.
`;

  const canInline =
    designMd !== null &&
    designMd.length > 0 &&
    header.length + designMd.length + 40 <= COPY_PROMPT_MAX_CHARS;

  if (canInline && designMd !== null) {
    return `${header}
--- BEGIN DESIGN.MD ---

${designMd}

--- END DESIGN.MD ---`;
  }

  return `${header}
The complete original design document is delivered as the downloadable file "${fileName}". Download and read that file in full before applying the design system; its contents are not truncated or summarized here.
`;
}

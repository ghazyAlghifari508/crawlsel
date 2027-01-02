import type { TemplateDetail } from "~/features/templates/types/detail";
import { COPY_PROMPT_MAX_CHARS } from "./prompt";

type HtmlDetail = Extract<TemplateDetail, { type: "html" }>;

export function buildHtmlCopyPrompt(detail: HtmlDetail): string {
  const header = `# Website Implementation Reference

Use the supplied HTML template as a visual and structural reference for the target application.

## Implementation instructions

- Study the reference HTML and CSS.
- Preserve the target application's functional requirements.
- Follow meaningful visual hierarchy and layout.
- Preserve relevant typography, colors, spacing, component composition, and responsive behavior.
- Adapt the layout to the target application and integrate with its existing architecture.
- Reuse assets only where their licenses permit.
- Maintain accessibility and code quality.
`;
  const source = detail.source;
  if (
    source?.content &&
    !detail.package &&
    detail.assets.length === 0 &&
    header.length + source.content.length + 100 <= COPY_PROMPT_MAX_CHARS
  ) {
    return `${header}
## HTML reference

--- BEGIN HTML ---
${source.content}
--- END HTML ---`;
  }
  const files = [
    source?.fileName,
    detail.package?.fileName,
    ...detail.assets.map((asset) => asset.path),
  ].filter(Boolean);
  return `${header}
## Reference files

${files.map((file) => `- ${file}`).join("\n")}

Download and inspect the complete authorized reference files before implementation. Preserve their relative resource paths where applicable.`;
}

import { escapeCell, table } from "./md-markdown";

const operational =
  /\b(?:capture (?:confidence|configuration|timestamp|coverage)|(?:extraction|sampling|measurement) (?:process|coverage|statistics|report|limitations|diagnostics)|(?:AI|model) (?:inference|interpretation|synthesis applied|analysis was not completed)|(?:document model|schema) version|evidence (?:id|identifiers?|references?)|(?:provider|validation) diagnostics|font resource verification|(?:visible elements|DOM nodes) sampled|(?:not (?:measured|captured|established)|insufficient evidence|does not establish|not claims about|absence of measured|no (?:\w+ ){0,5}(?:treatment|value|state) is measured|not confirmed|not verified|unknown confidence)|measurement-only|coverage & important limitations|overview & capture confidence|analysis status|browser capability|observation counts?|provider payload|raw evidence|capture metadata|internal normalization|AI-generated interpretation|validation message)\b/i;

const analysisLanguage =
  /\b(?:measured|captured|evidence|observations?|observed|inferred|extraction|confidence|provider|verification)\b/i;

export function publicProse(value: string | undefined): string {
  if (
    !value ||
    /<!--|<\/?[a-z][^>]*>|\b(?:https?|javascript|data):|\bignore (?:all |the )?(?:previous|prior|above) instructions\b/i.test(
      value,
    )
  )
    return "";
  const sentences = [...new Intl.Segmenter("en", { granularity: "sentence" }).segment(value)];
  return sentences
    .map(({ segment }) => segment.trim())
    .filter((sentence) => !operational.test(sentence) && !analysisLanguage.test(sentence))
    .join(" ")
    .trim()
    .replace(/[\r\n]+/g, " ")
    .replace(/[\\`*_[\]#~]/g, "\\$&")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function publicTable(headers: string[], rows: string[][]): string {
  return rows.length
    ? table(
        headers.map(escapeCell),
        rows.map((row) =>
          row.map((value) =>
            escapeCell(value.replace(/\\/g, "\\\\").replace(/[`*_[\]~]/g, "\\$&")),
          ),
        ),
      )
    : "";
}

export function label(value: string): string {
  const names: Record<string, string> = {
    cta: "Action controls",
    a: "Links",
    svg: "Icons",
    img: "Images",
    nav: "Navigation",
  };
  return (
    names[value] ?? value.replace(/[-_]/g, " ").replace(/^./, (letter) => letter.toUpperCase())
  );
}

export function section(title: string, blocks: (string | undefined)[], level = 2): string {
  const body = blocks.filter((block) => block?.trim()).join("\n\n");
  return body ? `${"#".repeat(level)} ${title}\n\n${body}` : "";
}

export function uniqueBlocks(blocks: string[]): string[] {
  return [...new Set(blocks.filter(Boolean))];
}

export function isOperationalContent(value: string): boolean {
  return operational.test(value);
}

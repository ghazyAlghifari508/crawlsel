export type TableAlignment = "left" | "center" | "right";

interface MarkdownListItem {
  text: string;
  task: "checked" | "unchecked" | null;
  children: MarkdownListBlock[];
}

export interface MarkdownListBlock {
  ordered: boolean;
  items: MarkdownListItem[];
}

export type MarkdownBlock =
  | { kind: "heading"; level: number; text: string }
  | { kind: "paragraph"; text: string }
  | { kind: "blockquote"; text: string }
  | { kind: "code"; language: string; lines: string[] }
  | ({ kind: "list" } & MarkdownListBlock)
  | {
      kind: "table";
      headers: string[];
      alignments: (TableAlignment | null)[];
      rows: string[][];
    }
  | { kind: "rule" };

const LIST_ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const TASK_ITEM = /^\[([ xX])\]\s+(.*)$/;

function indentWidth(whitespace: string): number {
  let width = 0;
  for (const char of whitespace) width += char === "\t" ? 4 : 1;
  return width;
}

interface ListLine {
  indent: number;
  ordered: boolean;
  text: string;
}

function parseListLine(line: string): ListLine | null {
  const match = LIST_ITEM.exec(line);
  if (!match) return null;
  return {
    indent: indentWidth(match[1] ?? ""),
    ordered: /^\d/.test(match[2] ?? ""),
    text: match[3] ?? "",
  };
}

function parseTask(text: string): { text: string; task: "checked" | "unchecked" | null } {
  const match = TASK_ITEM.exec(text);
  if (!match) return { text, task: null };
  return { text: match[2] ?? "", task: match[1] === " " ? "unchecked" : "checked" };
}

function parseList(
  lines: string[],
  start: number,
  baseIndent: number,
  ordered: boolean,
): { list: MarkdownListBlock; next: number } {
  const items: MarkdownListItem[] = [];
  let index = start;
  while (index < lines.length) {
    const raw = lines[index] ?? "";
    if (!raw.trim()) {
      let lookahead = index + 1;
      while (lookahead < lines.length && !(lines[lookahead] ?? "").trim()) lookahead += 1;
      const nextLine = lookahead < lines.length ? parseListLine(lines[lookahead] ?? "") : null;
      if (!nextLine || nextLine.indent < baseIndent) break;
      index = lookahead;
      continue;
    }
    const parsed = parseListLine(raw);
    if (!parsed || parsed.indent < baseIndent) break;
    if (parsed.indent > baseIndent) {
      const parent = items.at(-1);
      if (!parent) break;
      const nested = parseList(lines, index, parsed.indent, parsed.ordered);
      if (nested.list.items.length === 0) break;
      parent.children.push(nested.list);
      index = nested.next;
      continue;
    }
    if (parsed.ordered !== ordered) break;
    const task = parseTask(parsed.text);
    items.push({ text: task.text, task: task.task, children: [] });
    index += 1;
  }
  return { list: { ordered, items }, next: index };
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim();
  const inner = trimmed.startsWith("|") ? trimmed.slice(1) : trimmed;
  const body = inner.endsWith("|") ? inner.slice(0, -1) : inner;
  const cells: string[] = [];
  let current = "";
  for (let index = 0; index < body.length; index += 1) {
    const char = body[index];
    if (char === "\\" && body[index + 1] === "|") {
      current += "|";
      index += 1;
      continue;
    }
    if (char === "|") {
      cells.push(current.trim());
      current = "";
      continue;
    }
    current += char;
  }
  cells.push(current.trim());
  return cells;
}

function isAlignmentRow(line: string): boolean {
  if (!line.includes("|")) return false;
  const cells = splitTableRow(line);
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function parseAlignments(line: string): (TableAlignment | null)[] {
  return splitTableRow(line).map((cell) => {
    const starts = cell.startsWith(":");
    const ends = cell.endsWith(":");
    if (starts && ends) return "center";
    if (ends) return "right";
    if (starts) return "left";
    return null;
  });
}

function isTableStart(lines: string[], index: number): boolean {
  const current = lines[index]?.trim() ?? "";
  const next = lines[index + 1]?.trim() ?? "";
  return current.startsWith("|") && next.startsWith("|") && isAlignmentRow(next);
}

function isBlockStart(lines: string[], index: number): boolean {
  const line = lines[index] ?? "";
  const trimmed = line.trim();
  if (!trimmed) return true;
  if (/^#{1,6}\s+/.test(trimmed)) return true;
  if (/^```/.test(trimmed)) return true;
  if (/^>\s?/.test(trimmed)) return true;
  if (/^\s*(?:[-*+]|\d+[.)])\s+/.test(line)) return true;
  if (/^(-{3,}|\*{3,})$/.test(trimmed)) return true;
  return isTableStart(lines, index);
}

/**
 * Parses stored Markdown into the block model rendered by
 * `MarkdownDocumentView`. It is deliberately small and dependency-free:
 * raw HTML is never parsed, and the input string is never mutated.
 */
export function parseMarkdownBlocks(markdown: string): MarkdownBlock[] {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const blocks: MarkdownBlock[] = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index] ?? "";
    const trimmed = line.trim();
    if (!trimmed) {
      index += 1;
      continue;
    }
    const fence = trimmed.match(/^```([\w-]*)\s*$/);
    if (fence) {
      const language = fence[1] ?? "";
      const codeLines: string[] = [];
      index += 1;
      while (index < lines.length && !(lines[index] ?? "").trim().startsWith("```")) {
        codeLines.push(lines[index] ?? "");
        index += 1;
      }
      if (index < lines.length) index += 1;
      blocks.push({ kind: "code", language, lines: codeLines });
      continue;
    }
    const heading = trimmed.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      blocks.push({ kind: "heading", level: heading[1]?.length ?? 1, text: heading[2] ?? "" });
      index += 1;
      continue;
    }
    if (isTableStart(lines, index)) {
      const headers = splitTableRow(lines[index] ?? "");
      const alignments = parseAlignments(lines[index + 1] ?? "");
      index += 2;
      const rows: string[][] = [];
      while (index < lines.length && (lines[index] ?? "").trim().startsWith("|")) {
        if (!isAlignmentRow(lines[index] ?? "")) {
          rows.push(splitTableRow(lines[index] ?? ""));
        }
        index += 1;
      }
      blocks.push({ kind: "table", headers, alignments, rows });
      continue;
    }
    if (/^>\s?/.test(trimmed)) {
      const parts: string[] = [];
      while (index < lines.length) {
        const current = (lines[index] ?? "").trim();
        if (!current.startsWith(">")) break;
        parts.push(current.replace(/^>\s?/, ""));
        index += 1;
      }
      blocks.push({ kind: "blockquote", text: parts.join(" ").trim() });
      continue;
    }
    const listStart = parseListLine(line);
    if (listStart) {
      const parsed = parseList(lines, index, listStart.indent, listStart.ordered);
      if (parsed.list.items.length > 0) {
        blocks.push({ kind: "list", ...parsed.list });
        index = parsed.next;
        continue;
      }
    }
    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      blocks.push({ kind: "rule" });
      index += 1;
      continue;
    }
    const paragraph: string[] = [trimmed];
    index += 1;
    while (index < lines.length && !isBlockStart(lines, index)) {
      paragraph.push((lines[index] ?? "").trim());
      index += 1;
    }
    blocks.push({ kind: "paragraph", text: paragraph.join(" ") });
  }
  return blocks;
}

/**
 * Short single-token values such as statuses, counts, hex colors and compact
 * identifiers should stay on one line in tables; descriptive text may wrap.
 */
export function isAtomicTableCell(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 40) return false;
  return !/\s/.test(trimmed);
}

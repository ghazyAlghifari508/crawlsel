import type { Code, Image, Link, List, ListItem, Node, Table } from "mdast";
import remarkFrontmatter from "remark-frontmatter";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { safeHttpUrl } from "~/lib/safe-url";
import {
  countSubtreeNodes,
  extractInlineCodes,
  type FrontmatterHints,
  inspectTreeBounds,
  lineOf,
  nodePlainText,
  parseFrontmatterHints,
  phrasingText,
} from "./ast-text";
import {
  addWarning,
  isWithinBudget,
  normalizeHeading,
  PARSER_LIMITS,
  type ParseBudget,
} from "./constants";

export type { FrontmatterHints };

interface AstListItem {
  text: string;
  inlineCodes: string[];
  line: number;
  depth: number;
  children: AstListItem[];
}

interface AstTable {
  headers: string[];
  rows: { cells: string[]; inlineCodes: string[][]; line: number }[];
  line: number;
  index: number;
}

export interface AstCodeBlock {
  lang: string;
  meta: string;
  value: string;
  line: number;
  index: number;
}

interface AstInlineCode {
  value: string;
  contextText: string;
  line: number;
}

interface AstLink {
  text: string;
  url: string;
  line: number;
}

interface AstImage {
  alt: string;
  url: string | null;
  line: number;
}

export interface DocumentSection {
  id: string;
  title: string;
  normalizedTitle: string;
  level: number;
  parentId: string | null;
  path: string[];
  line: number;
  paragraphs: { text: string; inlineCodes: string[]; line: number }[];
  blockquotes: { text: string; line: number }[];
  lists: { ordered: boolean; items: AstListItem[]; line: number }[];
  tables: AstTable[];
  codeBlocks: AstCodeBlock[];
  inlineCodes: AstInlineCode[];
  links: AstLink[];
  images: AstImage[];
  htmlNodeCount: number;
}

export interface ParsedMarkdownDocument {
  sections: DocumentSection[];
  frontmatter: FrontmatterHints | null;
  hadHtmlNodes: boolean;
  nodeCount: number;
  maxDepth: number;
  warnings: string[];
}

function parseListItems(list: List, depth: number): AstListItem[] {
  if (depth > 8) return [];
  const items: AstListItem[] = [];
  for (const child of list.children as ListItem[]) {
    const textParts: string[] = [];
    const inlineCodes: string[] = [];
    const nested: AstListItem[] = [];
    for (const itemChild of child.children) {
      if (itemChild.type === "paragraph") {
        textParts.push(phrasingText(itemChild.children));
        inlineCodes.push(...extractInlineCodes(itemChild));
      } else if (itemChild.type === "list") {
        nested.push(...parseListItems(itemChild, depth + 1));
      } else if (itemChild.type !== "html") {
        textParts.push(nodePlainText(itemChild));
      }
    }
    const text = textParts.join(" ").replace(/\s+/g, " ").trim();
    if (text || nested.length > 0) {
      items.push({ text, inlineCodes, line: lineOf(child), depth, children: nested });
    }
  }
  return items;
}

function parseTableNode(node: Table, index: number, maxRows: number): AstTable | null {
  const [headerRow, ...bodyRows] = node.children;
  if (!headerRow) return null;
  const headers = headerRow.children.map((cell) => phrasingText(cell.children));
  const rows = bodyRows.slice(0, maxRows).map((row) => ({
    cells: row.children.map((cell) => phrasingText(cell.children)),
    inlineCodes: row.children.map((cell) => extractInlineCodes(cell)),
    line: lineOf(row),
  }));
  return { headers, rows, line: lineOf(node), index };
}

function createSection(
  id: string,
  title: string,
  level: number,
  parentId: string | null,
  path: string[],
  line: number,
): DocumentSection {
  return {
    id,
    title,
    normalizedTitle: normalizeHeading(title),
    level,
    parentId,
    path,
    line,
    paragraphs: [],
    blockquotes: [],
    lists: [],
    tables: [],
    codeBlocks: [],
    inlineCodes: [],
    links: [],
    images: [],
    htmlNodeCount: 0,
  };
}

function isLinkNode(node: Node): node is Link {
  return (
    node.type === "link" && "url" in node && typeof node.url === "string" && "children" in node
  );
}

function isImageNode(node: Node): node is Image {
  return node.type === "image" && "url" in node && typeof node.url === "string";
}

function isFrontmatterNode(node: Node): node is Node & { type: "yaml" | "toml"; value: string } {
  const kind: string = node.type;
  return (kind === "yaml" || kind === "toml") && "value" in node && typeof node.value === "string";
}

function recordMediaAndInline(node: Node, section: DocumentSection): void {
  const stack: { n: Node; depth: number }[] = [{ n: node, depth: 0 }];
  let visited = 0;
  while (stack.length > 0 && visited < 1_000) {
    const current = stack.pop();
    if (!current) break;
    visited += 1;
    const sub = current.n;
    if (sub.type === "html") {
      section.htmlNodeCount += 1;
    } else if (isLinkNode(sub)) {
      const safe = safeHttpUrl(sub.url);
      if (safe && section.links.length < 100) {
        section.links.push({ text: phrasingText(sub.children), url: safe, line: lineOf(sub) });
      }
    } else if (isImageNode(sub) && section.images.length < 100) {
      section.images.push({ alt: sub.alt ?? "", url: safeHttpUrl(sub.url), line: lineOf(sub) });
    }
    if (current.depth >= PARSER_LIMITS.maxAstDepth) continue;
    if ("children" in sub && Array.isArray(sub.children)) {
      for (let i = sub.children.length - 1; i >= 0; i -= 1) {
        const child = sub.children[i];
        if (child) stack.push({ n: child, depth: current.depth + 1 });
      }
    }
  }
}

const processor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkFrontmatter, ["yaml", "toml"]);

/**
 * Parses Markdown into a bounded hierarchical section tree using remark/mdast.
 * Raw HTML is counted and skipped; frontmatter is kept as untrusted text.
 */
export function parseMarkdownAst(text: string, budget?: ParseBudget): ParsedMarkdownDocument {
  const warnings: string[] = [];
  const root = processor.parse(text.replace(/^\uFEFF/, ""));
  const { nodeCount, maxDepth, truncated } = inspectTreeBounds(root, warnings);
  if (budget && !isWithinBudget(budget)) {
    addWarning(warnings, "Processing time budget exceeded during Markdown AST extraction.");
    return { sections: [], frontmatter: null, hadHtmlNodes: false, nodeCount, maxDepth, warnings };
  }

  let frontmatter: FrontmatterHints | null = null;
  let hadHtmlNodes = false;
  let tableCount = 0;
  let rowCount = 0;
  let codeBlockCount = 0;
  let consumedNodes = 1;

  const sections: DocumentSection[] = [];
  const stack: DocumentSection[] = [];
  let current = createSection("sec-0", "", 0, null, [], 1);

  const ensureCurrentAdded = () => {
    if (sections.length === 0 && !current.title) {
      const hasContent =
        current.paragraphs.length > 0 ||
        current.lists.length > 0 ||
        current.tables.length > 0 ||
        current.codeBlocks.length > 0 ||
        current.blockquotes.length > 0;
      if (hasContent) sections.push(current);
    }
  };

  for (const child of root.children) {
    if (budget && !isWithinBudget(budget)) {
      addWarning(warnings, "Processing time budget exceeded during Markdown AST extraction.");
      break;
    }
    if (truncated) {
      const remainingNodes = PARSER_LIMITS.maxAstNodes - consumedNodes;
      if (remainingNodes <= 0) break;
      const subtreeSize = countSubtreeNodes(child, remainingNodes);
      if (subtreeSize > remainingNodes) break;
      consumedNodes += subtreeSize;
    }
    if (isFrontmatterNode(child)) {
      if (!frontmatter) {
        frontmatter = parseFrontmatterHints(child.value, child.type);
      }
      continue;
    }

    if (child.type === "heading") {
      if (sections.length >= PARSER_LIMITS.maxSections) {
        addWarning(
          warnings,
          "Document exceeded maximum section limit; remaining headings skipped.",
        );
        break;
      }
      ensureCurrentAdded();
      const title = phrasingText(child.children);
      while (stack.length > 0 && (stack.at(-1)?.level ?? 0) >= child.depth) stack.pop();
      const parent = stack.at(-1) ?? null;
      const path = parent ? [...parent.path, title] : [title];
      current = createSection(
        `sec-${sections.length + 1}`,
        title,
        child.depth,
        parent?.id ?? null,
        path,
        lineOf(child),
      );
      sections.push(current);
      stack.push(current);
      continue;
    }

    if (child.type === "html") {
      hadHtmlNodes = true;
      current.htmlNodeCount += 1;
      continue;
    }

    recordMediaAndInline(child, current);
    if (current.htmlNodeCount > 0) hadHtmlNodes = true;

    if (child.type === "paragraph") {
      const textValue = phrasingText(child.children);
      const inlineCodes = extractInlineCodes(child);
      if (textValue) {
        current.paragraphs.push({ text: textValue, inlineCodes, line: lineOf(child) });
        for (const code of inlineCodes) {
          current.inlineCodes.push({ value: code, contextText: textValue, line: lineOf(child) });
        }
      }
    } else if (child.type === "blockquote") {
      const textValue = nodePlainText(child);
      if (textValue) current.blockquotes.push({ text: textValue, line: lineOf(child) });
    } else if (child.type === "list") {
      const items = parseListItems(child, 0);
      if (items.length > 0) {
        current.lists.push({ ordered: Boolean(child.ordered), items, line: lineOf(child) });
        const pushInline = (listItems: AstListItem[]) => {
          for (const item of listItems) {
            for (const code of item.inlineCodes) {
              current.inlineCodes.push({ value: code, contextText: item.text, line: item.line });
            }
            pushInline(item.children);
          }
        };
        pushInline(items);
      }
    } else if (child.type === "table") {
      if (tableCount >= PARSER_LIMITS.maxTables || rowCount >= PARSER_LIMITS.maxTableRows) {
        addWarning(warnings, "Table extraction reached configured bounds; extra tables skipped.");
        continue;
      }
      const parsed = parseTableNode(child, tableCount, PARSER_LIMITS.maxTableRows - rowCount);
      if (parsed) {
        tableCount += 1;
        rowCount += parsed.rows.length;
        current.tables.push(parsed);
      }
    } else if (child.type === "code") {
      if (codeBlockCount >= PARSER_LIMITS.maxCodeBlocks) {
        addWarning(
          warnings,
          "Code block extraction reached configured bounds; extra blocks skipped.",
        );
        continue;
      }
      const codeNode: Code = child;
      current.codeBlocks.push({
        lang: (codeNode.lang ?? "").trim().toLowerCase(),
        meta: (codeNode.meta ?? "").trim(),
        value: codeNode.value,
        line: lineOf(codeNode),
        index: codeBlockCount,
      });
      codeBlockCount += 1;
    }
  }

  ensureCurrentAdded();
  if (hadHtmlNodes) addWarning(warnings, "Embedded HTML nodes were ignored and never executed.");
  return { sections, frontmatter, hadHtmlNodes, nodeCount, maxDepth, warnings };
}

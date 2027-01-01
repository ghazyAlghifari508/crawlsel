import type { Node, Parent, PhrasingContent, Root } from "mdast";
import { visit } from "unist-util-visit";
import { addWarning, PARSER_LIMITS } from "./constants";

export interface FrontmatterHints {
  raw: string;
  format: "yaml" | "toml";
  title?: string;
  description?: string;
}

function isParent(node: Node): node is Parent {
  return "children" in node && Array.isArray((node as Parent).children);
}

export function lineOf(node: Node): number {
  return node.position?.start.line ?? 1;
}

export function extractInlineCodes(node: Node): string[] {
  const out: string[] = [];
  visit(node, (sub) => {
    if (sub.type === "inlineCode" && "value" in sub && typeof sub.value === "string") {
      const val = sub.value.trim();
      if (val) out.push(val);
    }
  });
  return out;
}

export function phrasingText(nodes: readonly PhrasingContent[], depth = 0): string {
  if (depth > PARSER_LIMITS.maxAstDepth) return "";
  const parts: string[] = [];
  for (const node of nodes) {
    if (node.type === "text" || node.type === "inlineCode") {
      parts.push(node.value);
    } else if (node.type === "break") {
      parts.push(" ");
    } else if (node.type === "image") {
      if (node.alt) parts.push(node.alt);
    } else if ("children" in node && Array.isArray(node.children)) {
      parts.push(phrasingText(node.children, depth + 1));
    }
  }
  return parts.join("").replace(/\s+/g, " ").trim();
}

export function nodePlainText(node: Node, depth = 0): string {
  if (depth > PARSER_LIMITS.maxAstDepth) return "";
  if ("value" in node && typeof node.value === "string") {
    return node.type === "html" ? "" : node.value.trim();
  }
  if (!isParent(node)) return "";
  return node.children
    .map((child) => {
      if (child.type === "html") return "";
      if (child.type === "paragraph" || child.type === "heading") {
        return phrasingText(child.children, depth + 1);
      }
      return nodePlainText(child, depth + 1);
    })
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseFrontmatterHints(raw: string, format: "yaml" | "toml"): FrontmatterHints {
  const hints: FrontmatterHints = { raw, format };
  for (const line of raw.split(/\r?\n/).slice(0, 40)) {
    const match = line.match(/^\s*(title|name|description|summary)\s*[:=]\s*(.+?)\s*$/i);
    if (!match?.[1] || !match[2]) continue;
    const key = match[1].toLowerCase();
    const cleaned = match[2].replace(/^["']|["']$/g, "").trim();
    if (!cleaned || /^https?:\/\//i.test(cleaned)) continue;
    if ((key === "title" || key === "name") && !hints.title) {
      hints.title = cleaned.slice(0, 120);
    } else if ((key === "description" || key === "summary") && !hints.description) {
      hints.description = cleaned.slice(0, 400);
    }
  }
  return hints;
}

export function inspectTreeBounds(
  root: Root,
  warnings: string[],
): { nodeCount: number; maxDepth: number; truncated: boolean; maxDepthExceeded: boolean } {
  const stack: { node: Node; depth: number }[] = [{ node: root, depth: 0 }];
  let nodeCount = 0;
  let maxDepth = 0;
  let truncated = false;
  let maxDepthExceeded = false;
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current) break;
    nodeCount += 1;
    if (current.depth > maxDepth) maxDepth = current.depth;
    if (nodeCount > PARSER_LIMITS.maxAstNodes) {
      truncated = true;
      addWarning(warnings, "Markdown AST exceeded node budget; trailing nodes were skipped.");
      break;
    }
    if (current.depth >= PARSER_LIMITS.maxAstDepth) {
      maxDepthExceeded = true;
      addWarning(warnings, "Markdown AST exceeded maximum nesting depth; deep nodes were skipped.");
      continue;
    }
    if (isParent(current.node)) {
      for (let i = current.node.children.length - 1; i >= 0; i -= 1) {
        const child = current.node.children[i];
        if (child) stack.push({ node: child, depth: current.depth + 1 });
      }
    }
  }
  return { nodeCount, maxDepth, truncated, maxDepthExceeded };
}

/** Counts subtree nodes up to a remaining budget, returning exact safe bound status. */
export function countSubtreeNodes(node: Node, maxRemaining: number): number {
  const stack: { n: Node; depth: number }[] = [{ n: node, depth: 0 }];
  let count = 0;
  while (stack.length > 0 && count <= maxRemaining) {
    const current = stack.pop();
    if (!current) break;
    count += 1;
    if (current.depth >= PARSER_LIMITS.maxAstDepth) continue;
    if (isParent(current.n)) {
      for (let i = current.n.children.length - 1; i >= 0; i -= 1) {
        const child = current.n.children[i];
        if (child) stack.push({ n: child, depth: current.depth + 1 });
      }
    }
  }
  return count;
}

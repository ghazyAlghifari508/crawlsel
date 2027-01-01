import type { ReferenceIssue } from "~/features/templates/types/design-review";
import {
  hasForbiddenKey,
  isWithinBudget,
  PARSER_LIMITS,
  type ParseBudget,
  truncate,
} from "./constants";

type ResolutionStatus =
  "literal" | "resolved" | "missing" | "circular" | "conflict" | "invalid" | "max_depth";

export interface ResolvableToken {
  name: string;
  authoredValue: string;
  reference?: string;
  /** Optional key used to index this entry inside the shared definitions graph. */
  definitionKey?: string;
  /** When false, entry consumes definitions without registering itself as one. */
  registerDefinition?: boolean;
}

export interface ResolvedTokenResult {
  resolvedValue?: string;
  status: ResolutionStatus;
  issue?: ReferenceIssue;
}

const CSS_VAR_RE = /var\(\s*(--[a-zA-Z0-9_-]+)(?:\s*,\s*([^)]+))?\)/g;
const DTCG_BRACE_RE = /\{([^{}\s]+)\}/g;
const JSON_POINTER_RE = /^#\/(.+)$/;

function isUnsafeRefTarget(ref: string): boolean {
  const lower = ref.toLowerCase();
  if (/^(?:https?:|javascript:|data:|vbscript:|file:)/.test(lower)) return true;
  if (lower.includes("url(")) return true;
  return ref.split(/[./]/).some((segment) => hasForbiddenKey(segment.trim()));
}

function normalizePointerToTokenName(pointer: string): string | null {
  const match = pointer.trim().match(JSON_POINTER_RE);
  if (!match?.[1]) return null;
  const segments = match[1]
    .split("/")
    .map((segment) => segment.replace(/~1/g, "/").replace(/~0/g, "~"));
  if (segments.some(hasForbiddenKey)) return null;
  const trimmed = segments.at(-1) === "$value" ? segments.slice(0, -1) : segments;
  return trimmed.join(".");
}

export function hasTokenReference(value: string): boolean {
  return value.includes("var(") || /\{[^{}\s]+\}/.test(value) || JSON_POINTER_RE.test(value.trim());
}

/**
 * Bounded reference resolver adapted from Style Dictionary's stack-based
 * cycle detection and DTCG alias syntax. Supports unified cross-source
 * definitions (CSS custom properties, Tailwind `@theme`, JSON DTCG, Markdown
 * token tables) while never fabricating values for unresolved references.
 */
export function resolveTokenReferences(
  tokens: readonly ResolvableToken[],
  options: { extraDefinitions?: ReadonlyMap<string, readonly string[]>; budget?: ParseBudget } = {},
): {
  results: Map<number, ResolvedTokenResult>;
  definitions: Map<string, string[]>;
  unresolvedReferences: ReferenceIssue[];
  circularReferences: ReferenceIssue[];
} {
  // Group distinct authored values by token name so conflicts never silently resolve.
  const definitions = new Map<string, string[]>();
  if (options.extraDefinitions) {
    for (const [key, vals] of options.extraDefinitions.entries()) {
      definitions.set(key, [...vals]);
    }
  }
  for (const token of tokens) {
    if (token.registerDefinition === false) continue;
    const defKey = token.definitionKey ?? token.name;
    if (!defKey) continue;
    const existing = definitions.get(defKey) ?? [];
    if (!existing.includes(token.authoredValue)) {
      existing.push(token.authoredValue);
    }
    definitions.set(defKey, existing);
  }

  const results = new Map<number, ResolvedTokenResult>();
  const unresolvedReferences: ReferenceIssue[] = [];
  const circularReferences: ReferenceIssue[] = [];
  const seenIssues = new Set<string>();

  const recordIssue = (issue: ReferenceIssue) => {
    const key = `${issue.kind}|${issue.tokenName}|${issue.reference}`;
    if (seenIssues.has(key)) return;
    seenIssues.add(key);
    if (issue.kind === "circular" && circularReferences.length < 100) {
      circularReferences.push(issue);
    } else if (unresolvedReferences.length < 200) {
      unresolvedReferences.push(issue);
    }
  };

  const resolveExpr = (
    ownerName: string,
    expr: string,
    stack: string[],
    depth: number,
  ): { value?: string; status: ResolutionStatus; issue?: ReferenceIssue } => {
    if (options.budget && !isWithinBudget(options.budget)) {
      return {
        status: "max_depth",
        issue: {
          tokenName: truncate(ownerName, 120),
          reference: truncate(expr, 1_000),
          kind: "max_depth",
        },
      };
    }
    if (!hasTokenReference(expr)) {
      return { value: expr, status: depth === 0 ? "literal" : "resolved" };
    }
    if (depth >= PARSER_LIMITS.maxReferenceDepth) {
      return {
        status: "max_depth",
        issue: {
          tokenName: truncate(ownerName, 120),
          reference: truncate(expr, 1_000),
          kind: "max_depth",
          chain: stack.slice(0, 32).map((s) => truncate(s, 120)),
        },
      };
    }

    const pointerTarget = normalizePointerToTokenName(expr);
    if (pointerTarget !== null) {
      if (isUnsafeRefTarget(pointerTarget)) {
        return {
          status: "invalid",
          issue: {
            tokenName: truncate(ownerName, 120),
            reference: truncate(expr, 1_000),
            kind: "invalid",
          },
        };
      }
      if (stack.includes(pointerTarget)) {
        return {
          status: "circular",
          issue: {
            tokenName: truncate(ownerName, 120),
            reference: truncate(expr, 1_000),
            kind: "circular",
            chain: [...stack.slice(stack.indexOf(pointerTarget)), pointerTarget].map((s) =>
              truncate(s, 120),
            ),
          },
        };
      }
      const candidates = definitions.get(pointerTarget);
      if (!candidates || candidates.length === 0) {
        return {
          status: "missing",
          issue: {
            tokenName: truncate(ownerName, 120),
            reference: truncate(expr, 1_000),
            kind: "missing",
          },
        };
      }
      if (candidates.length > 1) {
        return {
          status: "conflict",
          issue: {
            tokenName: truncate(ownerName, 120),
            reference: truncate(expr, 1_000),
            kind: "conflict",
          },
        };
      }
      return resolveExpr(ownerName, candidates[0] ?? "", [...stack, pointerTarget], depth + 1);
    }

    let failure: { status: ResolutionStatus; issue: ReferenceIssue } | null = null;
    const replaceToken = (rawRef: string, target: string, fallback?: string): string => {
      if (failure) return rawRef;
      if (isUnsafeRefTarget(target)) {
        failure = {
          status: "invalid",
          issue: {
            tokenName: truncate(ownerName, 120),
            reference: truncate(rawRef, 1_000),
            kind: "invalid",
          },
        };
        return rawRef;
      }
      if (stack.includes(target)) {
        const cycle = [...stack.slice(stack.indexOf(target)), target].map((s) => truncate(s, 120));
        failure = {
          status: "circular",
          issue: {
            tokenName: truncate(ownerName, 120),
            reference: truncate(rawRef, 1_000),
            kind: "circular",
            chain: cycle,
          },
        };
        return rawRef;
      }
      const candidates = definitions.get(target);
      if (!candidates || candidates.length === 0) {
        if (fallback !== undefined) {
          const fb = resolveExpr(ownerName, fallback.trim(), [...stack, target], depth + 1);
          if (fb.value !== undefined) {
            recordIssue({
              tokenName: truncate(ownerName, 120),
              reference: truncate(rawRef, 1_000),
              kind: "missing",
            });
            return fb.value;
          }
        }
        failure = {
          status: "missing",
          issue: {
            tokenName: truncate(ownerName, 120),
            reference: truncate(rawRef, 1_000),
            kind: "missing",
          },
        };
        return rawRef;
      }
      if (candidates.length > 1) {
        failure = {
          status: "conflict",
          issue: {
            tokenName: truncate(ownerName, 120),
            reference: truncate(rawRef, 1_000),
            kind: "conflict",
          },
        };
        return rawRef;
      }
      const next = resolveExpr(ownerName, candidates[0] ?? "", [...stack, target], depth + 1);
      if (next.value === undefined) {
        failure = next.issue
          ? { status: next.status, issue: next.issue }
          : {
              status: next.status,
              issue: {
                tokenName: truncate(ownerName, 120),
                reference: truncate(rawRef, 1_000),
                kind: next.status === "circular" ? "circular" : "missing",
              },
            };
        return rawRef;
      }
      return next.value;
    };

    let out = expr.replace(CSS_VAR_RE, (full, name: string, fallback?: string) =>
      replaceToken(full, name, fallback),
    );
    if (!failure) {
      out = out.replace(DTCG_BRACE_RE, (full, name: string) => replaceToken(full, name));
    }
    if (failure) {
      const f: { status: ResolutionStatus; issue: ReferenceIssue } = failure;
      return { status: f.status, issue: f.issue };
    }
    return { value: truncate(out, 1_000), status: "resolved" };
  };

  tokens.forEach((token, index) => {
    if (options.budget && !isWithinBudget(options.budget)) return;
    const ownerStack =
      token.registerDefinition === false ? [] : [token.definitionKey ?? token.name];
    const outcome = resolveExpr(token.name, token.authoredValue, ownerStack, 0);
    if (outcome.issue) recordIssue(outcome.issue);
    results.set(index, {
      ...(outcome.value !== undefined ? { resolvedValue: outcome.value } : {}),
      status: outcome.status,
      ...(outcome.issue ? { issue: outcome.issue } : {}),
    });
  });

  return { results, definitions, unresolvedReferences, circularReferences };
}

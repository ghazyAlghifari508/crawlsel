/**
 * Extracts a JSON object from a model completion that may wrap it in prose or a
 * markdown fence. Candidates are tried in order and the first one that parses
 * wins. Returns trimmed raw text when nothing validates so the caller can report
 * the schema/parse failure.
 */
function tryParse(candidate: string): string | null {
  try {
    JSON.parse(candidate);
    return candidate;
  } catch {
    return null;
  }
}

function scanBalancedObject(raw: string): string | null {
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;
  for (let index = 0; index < raw.length; index += 1) {
    const char = raw[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === "`") {
      const close = raw.indexOf("`", index + 1);
      index = close === -1 ? raw.length : close;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === "{") {
      if (depth === 0) start = index;
      depth += 1;
    } else if (char === "}") {
      if (depth === 0) continue;
      depth -= 1;
      if (depth === 0 && start !== -1) return raw.slice(start, index + 1);
    }
  }
  return null;
}

export function extractJson(raw: string): string {
  const greedy = raw.match(/```(?:json)?\s*([\s\S]*)```/i);
  if (greedy) {
    const valid = tryParse(greedy[1]?.trim() ?? "");
    if (valid !== null) return valid;
  }
  const lazy = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (lazy) {
    const valid = tryParse(lazy[1]?.trim() ?? "");
    if (valid !== null) return valid;
  }
  const scanned = scanBalancedObject(raw);
  if (scanned) {
    const valid = tryParse(scanned);
    if (valid !== null) return valid;
  }
  return raw.trim();
}

/** True when a response begins a JSON object but never closes it. */
export function looksTruncatedJson(raw: string): boolean {
  const firstBrace = raw.indexOf("{");
  if (firstBrace === -1) return false;
  const candidate = raw.slice(firstBrace);
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (const char of candidate) {
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === "{") depth += 1;
    else if (char === "}") depth -= 1;
  }
  return depth > 0 || inString;
}

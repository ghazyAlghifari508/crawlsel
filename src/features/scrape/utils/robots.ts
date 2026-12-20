import { ROBOTS_USER_AGENT_TOKEN } from "~/lib/constants";

function agentApplies(value: string, token: string): boolean {
  const normalized = value.trim().toLowerCase();
  if (normalized === "*") {
    return true;
  }
  return normalized.includes(token.toLowerCase());
}

function ruleMatches(pattern: string, path: string): boolean {
  const escaped = pattern
    .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*")
    .replace(/\\\$$/, "$");
  return new RegExp(`^${escaped}`).test(path);
}

export function robotsAllows(
  content: string,
  path: string,
  token: string = ROBOTS_USER_AGENT_TOKEN,
): boolean {
  let applies = false;
  let inRules = false;
  const rules: Array<{ allow: boolean; value: string }> = [];
  for (const raw of content.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    const separator = line.indexOf(":");
    if (separator < 0) continue;
    const key = line.slice(0, separator).toLowerCase();
    const value = line.slice(separator + 1).trim();
    if (key === "user-agent") {
      if (inRules) {
        applies = false;
        inRules = false;
      }
      applies ||= agentApplies(value, token);
    } else if (key === "allow" || key === "disallow") {
      inRules = true;
      if (applies && value) {
        rules.push({ allow: key === "allow", value });
      }
    }
  }
  const matched = rules
    .filter(({ value }) => ruleMatches(value, path))
    .sort((a, b) => b.value.length - a.value.length || Number(b.allow) - Number(a.allow));
  return matched[0]?.allow ?? true;
}

export function hasApplicableCrawlDelay(
  content: string,
  token: string = ROBOTS_USER_AGENT_TOKEN,
): boolean {
  let applies = false;
  let inRules = false;
  for (const raw of content.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    const separator = line.indexOf(":");
    if (separator < 0) continue;
    const key = line.slice(0, separator).toLowerCase();
    const value = line.slice(separator + 1).trim();
    if (key === "user-agent") {
      if (inRules) {
        applies = false;
        inRules = false;
      }
      applies ||= agentApplies(value, token);
    } else if (key === "allow" || key === "disallow") {
      inRules = true;
    } else if (key === "crawl-delay") {
      inRules = true;
      if (applies && Number(value) > 0) {
        return true;
      }
    }
  }
  return false;
}

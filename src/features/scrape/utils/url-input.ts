/** Splits a pasted URL into its scheme and the rest, like the reference input. */
export function splitUrlInput(raw: string): { protocol: string; rest: string } {
  const match = /^(https?:\/\/)(.*)$/i.exec(raw.trim());
  return match
    ? { protocol: match[1].toLowerCase(), rest: match[2] }
    : { protocol: "https://", rest: raw };
}

export function joinUrlInput(protocol: string, rest: string): string {
  return /^[a-z][a-z\d+.-]*:/i.test(rest.trim()) && !/^[^/]+:\d+(?:\/|$)/.test(rest.trim())
    ? rest.trim()
    : `${protocol}${rest.trim()}`;
}

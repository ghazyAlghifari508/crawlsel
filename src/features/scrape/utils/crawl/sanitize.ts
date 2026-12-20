function stripControlCharacters(value: string): string {
  let result = "";
  for (const character of value) {
    const code = character.charCodeAt(0);
    if (code === 9 || code === 10 || code === 13 || (code >= 32 && code !== 127)) {
      result += character;
    }
  }
  return result;
}

/**
 * Converts untrusted page text into single-line Markdown prose. Angle brackets
 * are escaped so page content can never inject raw HTML into a Markdown render.
 */
export function sanitizeMarkdownText(value: string): string {
  return stripControlCharacters(value)
    .replace(/\r?\n/g, " ")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .trim();
}

export function escapeMarkdownCell(value: string): string {
  return sanitizeMarkdownText(value).replace(/\|/g, "\\|");
}

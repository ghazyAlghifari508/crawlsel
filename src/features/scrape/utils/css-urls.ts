const SKIP_URL = /^(data:|blob:|about:|javascript:|mailto:|tel:|#)/i;
const CSS_URL = /url\(\s*(['"]?)([^)'"\\]+)\1\s*\)/gi;

function resolveResource(raw: string, base: string): string | null {
  const trimmed = raw.trim().replace(/&(amp|#38|#x26);/gi, "&");
  if (!trimmed || SKIP_URL.test(trimmed)) {
    return null;
  }
  try {
    const absolute = new URL(trimmed, base);
    return absolute.protocol === "http:" || absolute.protocol === "https:" ? absolute.href : null;
  } catch {
    return null;
  }
}

export function rewriteCssUrls(
  css: string,
  base: string,
  resolve: (target: string) => string = (target) => target,
): string {
  const rewrite = (raw: string) => {
    const absolute = resolveResource(raw, base);
    return absolute ? resolve(absolute) : raw.trim();
  };
  const withUrls = css.replace(CSS_URL, (_match, quote: string, url: string) => {
    return `url(${quote}${rewrite(url)}${quote})`;
  });
  return withUrls.replace(
    /(^|[;{}]\s*)@import\s+(?!url\()(["'])([^"']+)\2/gi,
    (_match, prefix: string, quote: string, url: string) => {
      return `${prefix}@import url(${quote}${rewrite(url)}${quote})`;
    },
  );
}

import type { Page } from "playwright";

/**
 * Serializes the rendered document for preview reconstruction. Stylesheets,
 * style attributes with URLs and resource references are replaced by
 * placeholders the worker fills with captured bytes. Destructive: run it last,
 * in the disposable capture context.
 */

export interface SnapshotSheet {
  /** Stylesheet URL for `<link>` sheets. */
  href: string | null;
  baseUrl: string;
  /** CSSOM serialization or `<style>` text; null when only the response exists. */
  cssText: string | null;
  /** Use the captured response for `href` before `cssText`. */
  preferResponse: boolean;
  media: string;
  /** Inside SVG/MathML, where style text is entity-decoded. */
  foreign: boolean;
}

export interface PreviewSnapshot {
  /** Placeholders are `${marker}s0_` (sheets), `d0_` (declarations), `a0_` (assets). */
  marker: string;
  html: string;
  sheets: SnapshotSheet[];
  declarations: Array<{ css: string; baseUrl: string }>;
  assets: string[];
  /** The page declared both schemes and rendered light during capture. */
  forceLightScheme: boolean;
}

/** External `<use>` sprite files referenced by the document. */
export function collectSpriteUrls(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const urls = new Set<string>();
    const roots: ParentNode[] = [document];
    for (const root of roots) {
      for (const element of root.querySelectorAll("*")) {
        if (element.shadowRoot) roots.push(element.shadowRoot);
        if (element.localName !== "use") continue;
        const href = element.getAttribute("href") ?? element.getAttribute("xlink:href");
        if (!href || href.startsWith("#")) continue;
        try {
          const url = new URL(href, document.baseURI);
          if (!url.hash) continue;
          url.hash = "";
          urls.add(url.href);
        } catch {
          // An unresolvable reference stays external and is dropped later.
        }
      }
    }
    return [...urls];
  });
}

export function takePreviewSnapshot(
  page: Page,
  input: { marker: string; sprites: Record<string, string> },
): Promise<PreviewSnapshot> {
  return page.evaluate(snapshotInPage, input);
}

// Serialized into the page by Playwright: keep it self-contained.
function snapshotInPage({
  marker,
  sprites,
}: {
  marker: string;
  sprites: Record<string, string>;
}): PreviewSnapshot {
  const sheets: SnapshotSheet[] = [];
  const declarations: Array<{ css: string; baseUrl: string }> = [];
  const assets: string[] = [];
  const absolute = (value: string) => {
    try {
      return new URL(value, document.baseURI).href;
    } catch {
      return null;
    }
  };
  const placeholder = (url: string) =>
    url.startsWith("data:") ? url : `${marker}a${assets.push(url) - 1}_`;
  const rulesOf = (sheet: CSSStyleSheet | null) => {
    try {
      return sheet ? Array.from(sheet.cssRules, (rule) => rule.cssText).join("\n") : null;
    } catch {
      return null;
    }
  };
  const parseSrcset = (value: string) => {
    const found: Array<{ url: string; descriptor: string }> = [];
    let rest = value.replace(/^[\s,]+/, "");
    while (rest) {
      const url = /^\S+/.exec(rest)?.[0] ?? "";
      rest = rest.slice(url.length);
      if (url.endsWith(",")) {
        found.push({ url: url.replace(/,+$/, ""), descriptor: "" });
      } else {
        const descriptor = /^[^,]*/.exec(rest)?.[0] ?? "";
        rest = rest.slice(descriptor.length);
        found.push({ url, descriptor: descriptor.trim() });
      }
      rest = rest.replace(/^[\s,]+/, "");
    }
    return found;
  };

  const roots: Array<Document | ShadowRoot> = [document];
  for (const root of roots) {
    for (const element of root.querySelectorAll("*")) {
      if (element.shadowRoot) roots.push(element.shadowRoot);
    }
  }

  // Measure everything before stylesheets are removed and layout changes.
  const rootScheme = getComputedStyle(document.documentElement).colorScheme;
  const frames = roots.flatMap((root) =>
    Array.from(root.querySelectorAll<HTMLElement>("iframe, frame"), (element) => ({
      element,
      width: element.offsetWidth,
      height: element.offsetHeight,
    })),
  );
  const pending: Array<{ node: Element; sheet: SnapshotSheet | null }> = [];
  const adopted: Array<{ root: Document | ShadowRoot; sheet: SnapshotSheet }> = [];
  for (const root of roots) {
    for (const node of root.querySelectorAll("style[data-crawlsel-adopted]")) node.remove();
    for (const node of root.querySelectorAll<HTMLStyleElement | HTMLLinkElement>("style, link")) {
      const isLink = node.localName === "link";
      const rel = node.getAttribute("rel") ?? "";
      if (isLink && !/(^|\s)stylesheet(\s|$)/i.test(rel)) continue;
      if (node.sheet?.disabled || node.hasAttribute("disabled") || /alternate/i.test(rel)) {
        pending.push({ node, sheet: null });
        continue;
      }
      const media = node.getAttribute("media") ?? "";
      const cssom = rulesOf(node.sheet);
      if (isLink) {
        const href = absolute(node.getAttribute("href") ?? "");
        const baseUrl = href ?? document.baseURI;
        const sheet = {
          href,
          baseUrl,
          cssText: cssom,
          preferResponse: true,
          media,
          foreign: false,
        };
        pending.push({ node, sheet });
        continue;
      }
      let cssText = node.textContent ?? "";
      if (cssom !== null) {
        // Rules changed through the CSSOM never reach textContent.
        const probe = new CSSStyleSheet();
        probe.replaceSync(cssText);
        if (rulesOf(probe) !== cssom) cssText = cssom;
      }
      const foreign = node.namespaceURI !== "http://www.w3.org/1999/xhtml";
      const sheet = {
        href: null,
        baseUrl: document.baseURI,
        cssText,
        preferResponse: false,
        media,
      };
      pending.push({ node, sheet: { ...sheet, foreign } });
    }
    for (const constructed of root.adoptedStyleSheets) {
      if (constructed.disabled) continue;
      const sheet = {
        href: null,
        baseUrl: document.baseURI,
        cssText: rulesOf(constructed),
        preferResponse: false,
        media: constructed.media.mediaText,
        foreign: false,
      };
      adopted.push({ root, sheet });
    }
  }

  for (const root of roots) {
    for (const image of root.querySelectorAll("img")) {
      const sources =
        image.parentElement?.localName === "picture"
          ? Array.from(image.parentElement.querySelectorAll(":scope > source"))
          : [];
      const candidates = [...sources, image].flatMap((element) =>
        parseSrcset(element.getAttribute("srcset") ?? "").map((entry) => ({ ...entry, element })),
      );
      const chosen = image.currentSrc || image.getAttribute("src") || candidates[0]?.url;
      const url = chosen ? (chosen.startsWith("data:") ? chosen : absolute(chosen)) : null;
      const match = candidates.find((candidate) => absolute(candidate.url) === url);
      const sizes = match?.element.getAttribute("sizes");
      for (const source of sources) source.remove();
      for (const name of ["srcset", "sizes", "loading"]) image.removeAttribute(name);
      if (!url) continue;
      if (match && match.element !== image) {
        for (const name of ["width", "height"]) {
          const value = match.element.getAttribute(name);
          if (value) image.setAttribute(name, value);
        }
      }
      if (match?.descriptor && match.descriptor !== "1x") {
        // Keeping the descriptor keeps the same density-corrected natural size.
        image.setAttribute("srcset", `${placeholder(url)} ${match.descriptor}`);
        if (sizes && match.descriptor.endsWith("w")) image.setAttribute("sizes", sizes);
        image.removeAttribute("src");
      } else {
        image.setAttribute("src", placeholder(url));
      }
    }
    for (const media of root.querySelectorAll("video, audio")) {
      const poster = media.getAttribute("poster");
      const url = poster ? absolute(poster) : null;
      if (url) media.setAttribute("poster", placeholder(url));
      media.removeAttribute("src");
      media.removeAttribute("autoplay");
      for (const child of media.querySelectorAll("source, track")) child.remove();
    }
    for (const element of root.querySelectorAll(
      'input[type="image" i], image, feImage, [background]',
    )) {
      for (const name of ["src", "href", "xlink:href", "background"]) {
        const value = element.getAttribute(name);
        if (!value || value.startsWith("#")) continue;
        const url = absolute(value);
        if (url) element.setAttribute(name, placeholder(url));
      }
    }
    const imported = new Map<string, string>();
    for (const use of root.querySelectorAll("use")) {
      const name = use.hasAttribute("href") ? "href" : "xlink:href";
      const value = use.getAttribute(name);
      if (!value || value.startsWith("#")) continue;
      const [file = "", fragment] = (absolute(value) ?? "").split("#");
      if (!fragment) continue;
      let prefix = imported.get(file);
      if (prefix === undefined) {
        const source = sprites[file];
        if (!source) continue;
        const sprite = new DOMParser().parseFromString(source, "image/svg+xml");
        if (sprite.getElementsByTagName("parsererror").length > 0) continue;
        prefix = `${marker}sp${imported.size}-`;
        imported.set(file, prefix);
        for (const element of sprite.querySelectorAll("*")) {
          for (const attribute of element.attributes) {
            if (attribute.name === "id") attribute.value = `${prefix}${attribute.value}`;
            else if (attribute.localName === "href" && attribute.value.startsWith("#")) {
              attribute.value = `#${prefix}${attribute.value.slice(1)}`;
            } else {
              attribute.value = attribute.value.replace(/url\(\s*(['"]?)#/g, `url($1#${prefix}`);
            }
          }
        }
        const holder = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        holder.setAttribute("aria-hidden", "true");
        holder.setAttribute("style", "position:absolute;width:0;height:0;overflow:hidden");
        for (const child of sprite.documentElement.children) {
          holder.append(document.importNode(child, true));
        }
        (root instanceof ShadowRoot ? root : document.body).append(holder);
      }
      use.setAttribute(name, `#${prefix}${fragment}`);
    }
  }

  for (const { element, width, height } of frames) {
    const box = document.createElement("span");
    for (const name of ["id", "class"]) {
      const value = element.getAttribute(name);
      if (value) box.setAttribute(name, value);
    }
    box.setAttribute(
      "style",
      width && height ? `display:inline-block;width:${width}px;height:${height}px` : "display:none",
    );
    element.replaceWith(box);
  }
  for (const root of roots) {
    for (const canvas of root.querySelectorAll<HTMLCanvasElement>("canvas[data-crawlsel-canvas]")) {
      canvas.style.backgroundSize = "100% 100%";
    }
    for (const element of root.querySelectorAll("[style]")) {
      const css = element.getAttribute("style") ?? "";
      if (!/url\(|image-set\(/i.test(css)) continue;
      const index = declarations.push({ css, baseUrl: document.baseURI }) - 1;
      element.setAttribute("style", `${marker}d${index}_`);
    }
  }
  for (const { node, sheet } of pending) {
    if (!sheet) {
      node.remove();
      continue;
    }
    const style = sheet.foreign
      ? document.createElementNS(node.namespaceURI, "style")
      : document.createElement("style");
    style.textContent = `${marker}s${sheets.push(sheet) - 1}_`;
    node.replaceWith(style);
  }
  for (const { root, sheet } of adopted) {
    // Constructed sheets cascade after every document or shadow-tree sheet.
    const style = document.createElement("style");
    style.textContent = `${marker}s${sheets.push(sheet) - 1}_`;
    (root instanceof ShadowRoot ? root : document.body).append(style);
  }
  for (const root of roots) {
    for (const node of root.querySelectorAll(
      "script, noscript, template:not([shadowrootmode]), link, meta[http-equiv], base",
    )) {
      node.remove();
    }
  }

  const html = document.documentElement;
  const shadowRoots = roots.filter((root) => root instanceof ShadowRoot);
  const inner = typeof html.getHTML === "function" ? html.getHTML({ shadowRoots }) : html.innerHTML;
  const attributes = Array.from(html.attributes, (attribute) => {
    const value = attribute.value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
    return ` ${attribute.name}="${value}"`;
  }).join("");
  const doctype = document.compatMode === "BackCompat" ? "" : "<!DOCTYPE html>";
  return {
    marker,
    html: `${doctype}<html${attributes}>${inner}</html>`,
    sheets,
    declarations,
    assets,
    forceLightScheme: /light/.test(rootScheme) && /dark/.test(rootScheme),
  };
}

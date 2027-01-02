import { describe, expect, it } from "vitest";
import { buildSecurityHeaders, templateRouteSecurityPolicies } from "~/lib/security-headers";
import { prepareTemplatePreview, validateHtmlTemplate } from "./html-preview";
import { standalonePreviewDocument } from "./html-preview-http";

const encode = (text: string) => new TextEncoder().encode(text);

const fixture = `<!doctype html><html><head>
<link rel="stylesheet" href="styles/main.css">
<style>@media(max-width: 500px){main{display:block}} .fixed{width:1400px}</style>
</head><body><main style="min-height:250vh"><img src="assets/pixel.png">
<img src="https://evil.invalid/track"><script>parent.document.cookie</script>
<form action="/private"><button onclick="alert(1)">Send</button></form>
<a href="/private" target="_top">Navigate</a></main></body></html>`;

describe("template HTML preview preparation", () => {
  it("preserves responsive and fixed-width CSS and embeds only manifest resources", () => {
    const original = encode(fixture);
    const result = prepareTemplatePreview(original, [
      {
        path: "styles/main.css",
        contentType: "text/css",
        body: encode(".local{background:url(../assets/pixel.png)}"),
      },
      { path: "assets/pixel.png", contentType: "image/png", body: new Uint8Array([1, 2, 3]) },
    ]);
    expect(result).toContain("@media(max-width: 500px)");
    expect(result).toContain("width:1400px");
    expect(result).toContain("min-height:250vh");
    expect(result).toContain("data:image/png;base64,AQID");
    expect(result).toContain(".local");
    expect(result).not.toMatch(/evil\.invalid|<script|onclick=|action="\/private"|target="_top"/);
    expect(result).toContain("form-action 'none'");
    expect(new TextDecoder().decode(original)).toBe(fixture);
    expect(prepareTemplatePreview(encode('<img src="missing.png">'))).not.toContain(
      'src="missing.png"',
    );
  });

  it("wraps the document as an escaped sandboxed attribute and applies a dedicated host CSP", () => {
    const html = standalonePreviewDocument(
      '<html><body>"</iframe><script>bad()</script></body></html>',
    );
    expect(html).toContain('sandbox=""');
    expect(html).toContain('referrerpolicy="no-referrer"');
    expect(html).toContain("&quot;&lt;/iframe&gt;&lt;script&gt;");
    expect(html).not.toContain("<script>");
    const path = "/api/templates/example/preview";
    const headers = buildSecurityHeaders(path, {
      isProduction: true,
      routePolicies: templateRouteSecurityPolicies(path),
    });
    expect(headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(headers.get("content-security-policy")).toContain("form-action 'none'");
    expect(headers.get("x-frame-options")).toBe("DENY");
    expect(headers.get("cross-origin-opener-policy")).toBe("same-origin");
  });

  it("validates the original and preview without replacing original bytes", async () => {
    const original = encode(fixture);
    const artifacts = new Map([
      ["html_source", original],
      ["html_preview", original],
    ]);
    await expect(validateHtmlTemplate({ artifacts })).resolves.toEqual([]);
    artifacts.set("html_preview", encode("invalid"));
    await expect(validateHtmlTemplate({ artifacts })).resolves.toMatchObject([
      { code: "HTML_PREVIEW_INVALID" },
    ]);
  });
});

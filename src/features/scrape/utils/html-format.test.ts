import { describe, expect, it } from "vitest";
import { formatHtmlSource } from "~/features/scrape/utils/html-format";

describe("formatHtmlSource", () => {
  it("formats minified HTML with 2-space indentation and embedded CSS/JS", () => {
    const input =
      "<!DOCTYPE html><html><head><title>Test</title><style>body{margin:0;color:#fff}.a{padding:4px}</style></head><body><main><h1>Hi</h1><p>Hello &amp; <strong>world</strong></p><script>const x=1;if(x<2){console.log(x)}</script></main></body></html>";
    const result = formatHtmlSource(input);
    expect(result.status).toBe("formatted");
    if (result.status !== "formatted") return;
    expect(result.originalBytes).toBe(new TextEncoder().encode(input).byteLength);
    expect(result.formattedBytes).toBe(new TextEncoder().encode(result.html).byteLength);
    expect(result.html.split("\n").length).toBeGreaterThan(15);
    expect(result.html).toContain("\n  <head>");
    expect(result.html).toContain("\n    <title>Test</title>");
    expect(result.html).toContain("margin: 0;");
    expect(result.html).toContain("if (x < 2)");
    expect(result.html).toContain("&amp;");
    expect(result.html).toContain("<strong>world</strong>");
  });

  it("preserves already formatted HTML, pre/textarea whitespace, inline spacing, comments, templates, and custom elements", () => {
    const input = [
      "<!DOCTYPE html>",
      "<html>",
      "  <body>",
      "    <!-- lead comment -->",
      "    <pre>  keep   spaces\n\tand\ttabs</pre>",
      "    <textarea>  exact  \n  text </textarea>",
      "    <p><span>one</span> <span>two</span></p>",
      "    <my-widget><span>ok</span></my-widget>",
      "    <template><p>tpl</p></template>",
      "  </body>",
      "</html>",
    ].join("\n");
    const result = formatHtmlSource(input);
    expect(result.status).toBe("formatted");
    if (result.status !== "formatted") return;
    expect(result.html).toContain("<pre>  keep   spaces\n\tand\ttabs</pre>");
    expect(result.html).toContain("<textarea>  exact  \n  text </textarea>");
    expect(result.html).toContain("<span>one</span> <span>two</span>");
    expect(result.html).toContain("<my-widget><span>ok</span></my-widget>");
    expect(result.html).toContain("<!-- lead comment -->");
    expect(result.html).toContain("<template>");
  });

  it("preserves large data URIs, SVGs, malformed HTML, and untrusted executable markup as text", () => {
    const payload = `data:image/png;base64,${"A".repeat(20_000)}`;
    const input = `<div><p>unclosed<div>bad</div><img src="${payload}"><svg viewBox="0 0 10 10"><path d="M0 0L10 10"/></svg><script>alert("xss")</script><img src=x onerror="evil()"></div>`;
    const result = formatHtmlSource(input);
    expect(result.status).toBe("formatted");
    if (result.status !== "formatted") return;
    expect(result.html).toContain(payload);
    expect(result.html).toContain('alert("xss")');
    expect(result.html).toContain('onerror="evil()"');
    expect(result.html).toContain("<svg");
    expect(result.html).toContain("<path");
  });

  it("handles empty input and skips inputs exceeding maxBytes deterministically", () => {
    const empty = formatHtmlSource("");
    expect(empty.status).toBe("formatted");
    if (empty.status === "formatted") {
      expect(empty.html).toBe("");
      expect(empty.originalBytes).toBe(0);
    }
    const skipped = formatHtmlSource("<div>hello</div>", { maxBytes: 5 });
    expect(skipped).toEqual({
      status: "skipped",
      reason: "too-large",
      originalBytes: 16,
    });
  });

  it("formats a realistic ~500 KB minified HTML fixture without dropping body markup", () => {
    const css = Array.from(
      { length: 4_500 },
      (_, i) => `.c${i}{color:#ffffff;margin:${i}px;padding:${i % 12}px}`,
    ).join("");
    const body = Array.from(
      { length: 4_000 },
      (_, i) => `<section class="s-${i}"><h2>Title ${i}</h2><p>Body text ${i}</p></section>`,
    ).join("");
    const html = `<!DOCTYPE html><html><head><style>${css}</style></head><body>${body}</body></html>`;
    expect(html.length).toBeGreaterThan(500_000);
    const result = formatHtmlSource(html);
    expect(result.status).toBe("formatted");
    if (result.status !== "formatted") return;
    expect(result.html.split("\n").length).toBeGreaterThan(25_000);
    expect(result.html).toContain("Title 3999");
    expect(result.html).toContain("Body text 3999");
  });
});

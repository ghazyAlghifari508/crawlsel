import { describe, expect, it } from "vitest";
import { sanitizePreviewHtml } from "~/features/scrape/services/html/preview";
import { SCRAPE_PREVIEW_META_CSP } from "~/lib/security-headers";

describe("safe HTML preview sanitization", () => {
  it("removes scripts including unclosed blocks and preserves genuine content", () => {
    const source = `<!DOCTYPE html><html><head><title>Safe</title></head><body>
      <h1>Visible heading</h1>
      <script>window.evil = true;</script>
      <script src="/app.js"></script>
      <p>Real paragraph</p>
      <script>window.unclosed = true;`;
    const preview = sanitizePreviewHtml(source);
    expect(preview).not.toMatch(/<script/i);
    expect(preview).not.toContain("window.evil");
    expect(preview).not.toContain("window.unclosed");
    expect(preview).not.toContain("/app.js");
    expect(preview).toContain("<h1>Visible heading</h1>");
    expect(preview).toContain("<p>Real paragraph</p>");
    expect(source).toContain("window.evil = true;");
  });

  it("strips event handlers, active elements and unsafe navigation targets", () => {
    const source = `<html><head>
      <base href="https://evil.example/">
      <link rel="stylesheet" href="https://evil.example/a.css">
      <meta http-equiv="refresh" content="0;url=https://evil.example/">
      <meta http-equiv="Content-Security-Policy" content="default-src *">
    </head><body onload="steal()">
      <button onclick="steal()" ONFOCUS='steal()'>Go</button>
      <a id="ext" href="https://evil.example/path" target="_blank" ping="https://evil.example/ping">External</a>
      <a id="hash" href="#section">Jump</a>
      <form action="https://evil.example/post" method="post"><input name="x"></form>
      <iframe src="https://evil.example/frame" srcdoc="<script>alert(1)</script>"></iframe>
      <object data="https://evil.example/o"></object>
      <embed src="https://evil.example/e">
      <img src="https://evil.example/i.png" srcset="https://evil.example/2x.png 2x" alt="Remote">
      <img src="data:image/png;base64,AAAA" alt="Embedded">
      <div style="background-image:url(https://evil.example/bg.png);color:red">Styled</div>
      <p>Paragraph</p>
    </body></html>`;
    const preview = sanitizePreviewHtml(source);
    expect(preview).not.toMatch(/\son[a-z]+\s*=/i);
    expect(preview).not.toContain("steal()");
    expect(preview).not.toContain("evil.example");
    expect(preview).not.toContain("evil.example/frame");
    expect(preview).not.toContain("alert(1)");
    expect(preview).not.toMatch(/<iframe/i);
    expect(preview).not.toMatch(/<object/i);
    expect(preview).not.toMatch(/<embed/i);
    expect(preview).not.toMatch(/<base/i);
    expect(preview).not.toMatch(/<link/i);
    expect(preview).not.toContain('http-equiv="refresh"');
    expect(preview).not.toContain("default-src *");
    expect(preview.match(/http-equiv="Content-Security-Policy"/gi)).toHaveLength(1);
    expect(preview).not.toContain('href="https://evil.example');
    // A bare `#section` would navigate the srcdoc frame to the app URL.
    expect(preview).toContain('href="about:srcdoc#section"');
    expect(preview).toContain('src="data:image/png;base64,AAAA"');
    expect(preview).toContain("background-image:none");
    expect(preview).toContain("color:red");
    expect(preview).not.toContain("srcset=");
    expect(preview).toContain("<button>Go</button>");
    expect(preview).toContain("<p");
    expect(preview).toContain("<form");
  });

  it("sanitizes CSS imports and remote URLs while keeping embedded data URLs", () => {
    const source = `<html><head><style media="screen">
      @import url("https://evil.example/x.css");
      .hero{background:url("https://evil.example/a.png")}
      .data{background:url("data:image/svg+xml,%3Csvg%3E%3C/svg%3E")}
    </style></head><body><div class="data" style="background:url(&quot;data:image/webp;base64,AAAA&quot;)">x</div></body></html>`;
    const preview = sanitizePreviewHtml(source);
    expect(preview).not.toContain("@import");
    expect(preview).not.toContain("evil.example");
    expect(preview).toContain("data:image/svg+xml");
    expect(preview).toContain("data:image/webp;base64,AAAA");
    expect(preview).toContain('media="screen"');
  });

  it("injects a restrictive CSP meta and document shell even without a head", () => {
    const preview = sanitizePreviewHtml("<h1>Fragment</h1>");
    expect(preview).toContain('http-equiv="Content-Security-Policy"');
    expect(preview).toContain(SCRAPE_PREVIEW_META_CSP);
    expect(preview).toContain("default-src 'none'");
    expect(preview).toContain("connect-src 'none'");
    expect(preview).toContain("form-action 'none'");
    expect(preview).not.toContain("script-src");
    expect(preview).toContain("data-crawlsel-preview");
    expect(preview).toContain('name="referrer" content="no-referrer"');
    expect(preview).toContain("<h1>Fragment</h1>");
  });

  it("keeps embedded resources and local references that carry visual styling", () => {
    const preview = sanitizePreviewHtml(
      `<html><head><style>.a{mask:url(#m)}@font-face{font-family:F;src:url("data:font/woff2;base64,AA") format("woff2")}</style></head><body>
      <img srcset="data:image/png;base64,AA,BB 2x">
      <img alt="remote" srcset="data:image/png;base64,AA 1x, https://evil.example/2x.png 2x">
      <svg><use href="#star"></use><image href="data:image/png;base64,AA"></image></svg></body></html>`,
    );
    expect(preview).toContain('url("#m")');
    expect(preview).toContain("data:font/woff2;base64,AA");
    expect(preview).toContain('srcset="data:image/png;base64,AA,BB 2x"');
    expect(preview).not.toContain("evil.example");
    expect(preview).toContain('<use href="#star">');
    expect(preview).toContain('<image href="data:image/png;base64,AA">');
  });

  it("drops markup that would render or navigate without scripts", () => {
    const preview = sanitizePreviewHtml(
      `<html><body><noscript><p>enable js</p></noscript><xmp><style></xmp><meta http-equiv="refresh" content="0;url=https://evil.example/">
      <svg><a href="#x"><set attributeName="href" to="https://evil.example/smil"></set><animate attributeName="xlink:href" values="https://evil.example/a" /></a>
      <style><meta http-equiv="refresh" content="0;url=https://evil.example/svg"></style></svg><p>ok</p></body></html>`,
    );
    expect(preview).not.toContain("enable js");
    expect(preview).not.toContain("evil.example/smil");
    expect(preview).not.toContain("evil.example/a");
    expect(preview).not.toMatch(/<meta[^>]*refresh/i);
    expect(preview).toContain("<p>ok</p>");
  });

  it("closes style blocks where the browser does, so nothing hides behind them", () => {
    const preview = sanitizePreviewHtml(
      '<style>a{}</style x><meta http-equiv="refresh" content="0;url=https://evil.example/"><p>ok</p></style>',
    );
    expect(preview).not.toContain("evil.example");
    expect(preview).toContain("<p>ok</p>");
  });

  it("removes remote references hidden behind escaped CSS url() names", () => {
    const preview = sanitizePreviewHtml(
      `<div style="background:u\\72l(https://evil.example/e.png)">x</div><style>.b{background:image-set("https://evil.example/i.png" 1x)}</style>`,
    );
    expect(preview).not.toContain("evil.example");
  });

  it("keeps comments and unknown markup from becoming executable document content", () => {
    const preview = sanitizePreviewHtml(
      `<html><!-- <script>alert(1)</script> --><body><!--[if IE]><script>x()</script><![endif]--><p>ok</p></body></html>`,
    );
    expect(preview).not.toContain("alert(1)");
    expect(preview).not.toContain("x()");
    expect(preview).not.toContain("<!--");
    expect(preview).toContain("<p>ok</p>");
  });
});

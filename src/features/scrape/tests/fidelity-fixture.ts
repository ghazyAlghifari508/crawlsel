import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import type { FixtureRoute } from "./fixture-transport";

/**
 * Controlled page covering every CSS/resource path the HTML preview must
 * reconstruct, plus active content it must neutralize.
 */

const require = createRequire(import.meta.url);
const FONT = readFileSync(
  require.resolve("@fontsource/uncut-sans/files/uncut-sans-latin-400-normal.woff2"),
);

function svg(width: number, height: number, padding = 0): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><!--${"x".repeat(padding)}--><rect width="${width}" height="${height}" fill="teal"/></svg>`;
}

const PAGE = `<!doctype html>
<html lang="en" data-theme="fixture">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<meta http-equiv="refresh" content="600;url=https://evil.example/refresh">
<title>Fidelity fixture</title>
<link rel="stylesheet" href="assets/css/base.css">
<style>.order{color:rgb(10,0,0)}</style>
<link rel="stylesheet" href="/assets/css/later.css">
<link rel="stylesheet" href="/assets/css/print.css" media="print">
<link rel="stylesheet" href="/assets/css/missing.css">
<style>.order2{color:rgb(1,1,1)}</style>
<style id="cssom"></style>
</head>
<body>
<h1 class="brand font" id="title">Fidelity heading</h1>
<p class="order" id="order">order</p>
<p class="order2" id="order2">order2</p>
<p class="import-one" id="import-one">one</p>
<p class="import-two" id="import-two">two</p>
<p class="import-media" id="import-media">media</p>
<div class="hero" id="hero"></div>
<div id="inline-bg" style="width:20px;height:20px;background-image:url('assets/img/bg.svg')"></div>
<div class="responsive" id="responsive">responsive</div>
<p class="scheme" id="scheme">scheme</p>
<img id="plain" src="assets/img/plain.svg" alt="plain">
<img id="density" srcset="/assets/img/small.svg 1x, /assets/img/large.svg 2x" alt="density">
<img id="sized" srcset="/assets/img/small.svg 400w, /assets/img/large.svg 800w" sizes="200px" alt="sized">
<picture><source media="(min-width: 1000px)" srcset="/assets/img/wide.svg"><img id="picture" src="/assets/img/narrow.svg" alt="picture"></picture>
<img id="missing" src="/assets/img/missing.png" alt="missing">
<div class="big" id="big"></div>
<svg width="24" height="24"><use id="sprite" href="/assets/img/sprite.svg#star"></use></svg>
<div id="host"></div>
<p class="adopted" id="adopted">adopted</p>
<p class="inserted" id="inserted">inserted</p>
<a id="external" href="https://evil.example/x">external</a>
<a id="anchor" href="#title">anchor</a>
<a id="script-link" href="javascript:alert(1)">script link</a>
<form action="/submit"><input id="field" name="q"><button>go</button></form>
<svg width="12" height="12"><a href="#title"><set attributeName="href" to="https://evil.example/smil"/><rect width="12" height="12"/></a></svg>
<img src="x-missing" alt="handler" onerror="window.__handled=true">
<img src="https://tracker.example/pixel.png" alt="tracker">
<iframe src="/frame" width="200" height="40" title="frame"></iframe>
<noscript><p id="noscript">Enable JavaScript</p></noscript>
<div style="height:3000px"></div>
<img id="lazy" loading="lazy" src="/assets/img/lazy.svg" alt="lazy">
<script>
  document.querySelector("#cssom").sheet.insertRule(".inserted{color:rgb(44,44,44)}");
  const appended = document.createElement("style");
  appended.textContent = ".appended{color:rgb(55,55,55)}";
  document.head.appendChild(appended);
  const p = document.createElement("p");
  p.className = "appended";
  p.id = "appended";
  p.textContent = "appended";
  document.body.prepend(p);
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(".adopted{color:rgb(66,66,66)}");
  document.adoptedStyleSheets = [sheet];
  const root = document.getElementById("host").attachShadow({ mode: "open" });
  root.innerHTML = '<style>span{color:rgb(77,77,77)}</style><span id="shadow-text">Shadow text</span><img id="shadow-img" src="/assets/img/plain.svg" alt="shadow"><b id="shadow-adopted">adopted</b>';
  const shadowSheet = new CSSStyleSheet();
  shadowSheet.replaceSync("b{color:rgb(88,88,88)}");
  root.adoptedStyleSheets = [shadowSheet];
  document.getElementById("field").value = "typed";
</script>
<script src="/app.js"></script>
</body>
</html>`;

const BASE_CSS = `@import "nested/one.css";
@import url("wide.css") screen and (min-width: 1200px);
@font-face{font-family:"FixtureSans";src:url(../fonts/missing.woff) format("woff"), url(../fonts/uncut.woff2) format("woff2")}
:root{--brand:rgb(12,34,56)}
.brand{color:var(--brand)}
.hero{width:100px;height:100px;background-image:url(../img/bg.svg)}
.font{font-family:"FixtureSans",serif}
.scheme{color:rgb(0,0,0)}
@media (prefers-color-scheme: dark){.scheme{color:rgb(200,200,200)}}
@media (min-width:1200px){.responsive{width:321px}}
@media (max-width:800px){.responsive{width:111px}}
.order2{color:rgb(2,2,2)}
.big{width:10px;height:10px;background-image:url(../img/huge.svg)}
img{max-width:none}
`;

const CSS = "text/css";
const SVG = "image/svg+xml";

const ROUTES: Record<string, FixtureRoute> = {
  "/page": { contentType: "text/html; charset=utf-8", body: PAGE },
  "/frame": { contentType: "text/html", body: "<p>frame</p>" },
  "/app.js": { contentType: "text/javascript", body: "window.__external = true;" },
  "/assets/css/base.css": { contentType: CSS, body: BASE_CSS },
  "/assets/css/later.css": { contentType: CSS, body: ".order{color:rgb(0,10,0)}" },
  "/assets/css/print.css": { contentType: CSS, body: "body{color:rgb(255,0,0)!important}" },
  "/assets/css/nested/one.css": {
    contentType: CSS,
    body: '@import "two.css";\n.import-one{color:rgb(11,11,11)}',
  },
  "/assets/css/nested/two.css": {
    contentType: CSS,
    body: '@import "one.css";\n.import-two{color:rgb(22,22,22);background-image:url(../../img/bg.svg)}',
  },
  "/assets/css/wide.css": { contentType: CSS, body: ".import-media{color:rgb(33,33,33)}" },
  "/assets/fonts/uncut.woff2": { contentType: "font/woff2", body: FONT },
  "/assets/img/bg.svg": { contentType: SVG, body: svg(8, 8) },
  "/assets/img/plain.svg": { contentType: SVG, body: svg(30, 20) },
  "/assets/img/small.svg": { contentType: SVG, body: svg(40, 40) },
  "/assets/img/large.svg": { contentType: SVG, body: svg(80, 80) },
  "/assets/img/narrow.svg": { contentType: SVG, body: svg(50, 10) },
  "/assets/img/wide.svg": { contentType: SVG, body: svg(90, 10) },
  "/assets/img/lazy.svg": { contentType: SVG, body: svg(33, 33) },
  "/assets/img/huge.svg": { contentType: SVG, body: svg(10, 10, 2_200_000) },
  "/assets/img/sprite.svg": {
    contentType: SVG,
    body: '<svg xmlns="http://www.w3.org/2000/svg"><symbol id="star" viewBox="0 0 10 10"><rect width="10" height="10"/></symbol></svg>',
  },
};

export function fidelityRoutes(path: string): FixtureRoute | undefined {
  return ROUTES[path];
}

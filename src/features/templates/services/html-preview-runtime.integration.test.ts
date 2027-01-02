import { chromium } from "playwright";
import { expect, it } from "vitest";
import { TEMPLATE_PREVIEW_HOST_CSP } from "~/lib/security-headers";
import { calculateTemplateViewport } from "../components/detail/template-preview-frame";
import { prepareTemplatePreview } from "./html-preview";
import { standalonePreviewDocument } from "./html-preview-http";

const encode = (value: string) => new TextEncoder().encode(value);

/** Isolated document contract test only: no application UI, live site or screenshots. */
it("renders real media queries and scrolling in a sandboxed standalone HTML document", async () => {
  const original = encode(`<!doctype html><html><head>
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <link rel="stylesheet" href="styles/main.css">
    <style>
      main { min-height: 240vh; color: rgb(10, 20, 30); }
      @media(max-width: 800px) { main { color: rgb(20, 30, 40); } }
      @media(max-width: 420px) { main { color: rgb(30, 40, 50); } }
      .wide { width: 1440px; }
    </style>
    </head><body><main><img id="embedded" src="images/pixel.svg" srcset="images/pixel.svg 1x">
    <img src="https://untrusted.invalid/pixel"><div class="wide">Fixed width</div>
    <script>document.body.dataset.executed = "yes"; parent.location.href = "https://untrusted.invalid/";</script>
    <input onfocus="document.body.dataset.executed='yes'">
    </main></body></html>`);
  const sanitized = prepareTemplatePreview(original, [
    { path: "styles/main.css", contentType: "text/css", body: encode('@import "nested.css";') },
    {
      path: "styles/nested.css",
      contentType: "text/css",
      body: encode(".wide{background-color:rgb(40, 50, 60)}"),
    },
    {
      path: "images/pixel.svg",
      contentType: "image/svg+xml",
      body: encode(
        '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="5"><rect width="4" height="5" fill="red"/></svg>',
      ),
    },
  ]);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 640 } });
    const requested: string[] = [];
    await page.route("**/*", async (route) => {
      if (route.request().url() === "https://preview.test/") {
        await route.fulfill({
          contentType: "text/html",
          headers: { "Content-Security-Policy": TEMPLATE_PREVIEW_HOST_CSP },
          body: standalonePreviewDocument(sanitized),
        });
      } else {
        requested.push(route.request().url());
        await route.abort();
      }
    });
    await page.goto("https://preview.test/");
    const frame = page.frames()[1];
    if (!frame) throw new Error("Sandbox frame did not load");
    await frame.locator("main").waitFor();
    for (const [width, color] of [
      [1440, "rgb(10, 20, 30)"],
      [768, "rgb(20, 30, 40)"],
      [390, "rgb(30, 40, 50)"],
    ] as const) {
      await page.setViewportSize({ width, height: 640 });
      await expect.poll(() => frame.evaluate(() => innerWidth)).toBe(width);
      expect(
        await frame.locator("main").evaluate((element) => getComputedStyle(element).color),
      ).toBe(color);
    }
    expect(
      await frame.locator(".wide").evaluate((element) => element.getBoundingClientRect().width),
    ).toBe(1440);
    expect(
      await frame.locator(".wide").evaluate((element) => getComputedStyle(element).backgroundColor),
    ).toBe("rgb(40, 50, 60)");
    await expect
      .poll(() =>
        frame
          .locator("img#embedded")
          .evaluate((image) => (image instanceof HTMLImageElement ? image.naturalWidth : 0)),
      )
      .toBe(4);
    // The same CSS viewport sizing used in the detail frame remains real
    // even when the visual presentation is scaled inside a smaller host.
    await page.setViewportSize({ width: 720, height: 640 });
    const desktop = calculateTemplateViewport(720, 640, "Desktop");
    await page.locator("iframe").evaluate((element, viewport) => {
      if (!(element instanceof HTMLIFrameElement)) throw new Error("Missing iframe");
      element.style.width = `${viewport.viewportWidth}px`;
      element.style.height = `${viewport.viewportHeight}px`;
      element.style.transform = `scale(${viewport.scale})`;
      element.style.transformOrigin = "top left";
    }, desktop);
    await expect.poll(() => frame.evaluate(() => innerWidth)).toBe(1440);
    expect(await frame.locator("main").evaluate((element) => getComputedStyle(element).color)).toBe(
      "rgb(10, 20, 30)",
    );
    expect(
      await page.locator("iframe").evaluate((element) => element.getBoundingClientRect().width),
    ).toBe(720);
    await frame.evaluate(() => scrollTo(0, 500));
    await expect.poll(() => frame.evaluate(() => scrollY)).toBe(500);
    expect(await frame.evaluate(() => window.origin)).toBe("null");
    expect(await frame.locator("body").getAttribute("data-executed")).toBeNull();
    expect(requested).toEqual([]);
  } finally {
    await browser.close();
  }
}, 30_000);

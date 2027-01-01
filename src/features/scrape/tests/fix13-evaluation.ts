import { mkdir, writeFile } from "node:fs/promises";
import type { Browser } from "playwright";
import { compile } from "tailwindcss";
import { expect } from "vitest";
import type { GeneratedDesignMd } from "~/features/scrape/services/design/generate";
import { validatePublicDesignMd } from "~/features/scrape/utils/design/public-document";

export async function evaluatePublicArtifact(
  name: string,
  result: GeneratedDesignMd,
  generationMs: number,
  browser: Browser,
) {
  const started = performance.now();
  expect(validatePublicDesignMd(result.document, result.model)).toEqual([]);
  const validationMs = performance.now() - started;
  expect(result.document).not.toMatch(
    /Coverage & Important Limitations|Document model version|AI inference|Analysis status/i,
  );
  const theme = [...result.document.matchAll(/```css\n([\s\S]*?)```/g)]
    .map((match) => match[1])
    .find((body) => body?.includes("@theme"));
  expect(theme).toBeDefined();
  if (!theme) throw new Error("Missing Tailwind reference");
  const compiler = await compile(theme);
  const compiled = compiler.build([]);
  expect(compiled).toContain("--color-");
  expect(compiled).not.toContain("@theme");
  if (name === "editorial") {
    expect(result.document).toContain("Georgia");
    expect(result.document).toContain("42px");
    expect(result.document).toContain("46px");
    expect(result.document).toContain("13px");
    expect(result.document).toContain("italic");
    expect(result.document).toContain("576px");
    expect(result.document).not.toContain("## Component Specifications");
  } else if (name === "dense") {
    expect(result.document).toContain("## Component Specifications");
    expect(result.document).toContain("Action controls");
    expect(result.document).toContain("14px");
    expect(result.document).toContain("5px");
    expect(result.document).toContain("hover");
    expect(result.document).toContain("## Responsive Design");
  } else if (name === "marketing") {
    expect(result.document).toContain("Leading icon");
    expect(result.document).toContain("9px 19px");
    expect(result.document).toContain("rgba(255, 255, 255, 0.3)");
    expect(result.document).toContain("## Imagery & Art Direction");
    expect(result.document).toContain("## Responsive Design");
  }
  // Independent target markup applies the emitted CSS without copying the source DOM.
  const styles = [...result.document.matchAll(/```css\n([\s\S]*?)```/g)]
    .map((match) => match[1] ?? "")
    .filter((body) => !body.includes("@theme"))
    .join("\n");
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    const target =
      name === "editorial"
        ? '<h1 style="font-family:var(--font-display);font-size:var(--text-display);line-height:var(--leading-display);color:var(--color-text)">Independent heading</h1>'
        : name === "dense"
          ? '<article class="design-card"><p>Different application content</p></article>'
          : '<button class="design-cta"><span class="design-label-2">New action</span></button>';
    await page.setContent(`<style>${styles}</style>${target}`);
    const actual = await page
      .locator(name === "editorial" ? "h1" : name === "dense" ? "article" : "button")
      .evaluate((element) => {
        const style = getComputedStyle(element);
        return {
          family: style.fontFamily,
          size: style.fontSize,
          lineHeight: style.lineHeight,
          color: style.color,
          padding: style.padding,
          background: style.backgroundColor,
          radius: style.borderRadius,
        };
      });
    if (name === "editorial")
      expect(actual).toMatchObject({
        family: "Georgia, serif",
        size: "42px",
        lineHeight: "46px",
        color: "rgb(36, 36, 42)",
      });
    else if (name === "dense") expect(actual).toMatchObject({ padding: "14px", radius: "5px" });
    else if (name === "marketing")
      expect(actual).toMatchObject({
        padding: "9px 19px",
        radius: "0px",
        background: "rgba(255, 255, 255, 0.3)",
      });
  } finally {
    await context.close();
  }
  const output = {
    fixture: name,
    generationMs: Math.round(generationMs),
    validationMs: Math.round(validationMs),
    documentBytes: Buffer.byteLength(result.document),
    modelBytes: Buffer.byteLength(JSON.stringify(result.model.language)),
    heapUsedBytes: process.memoryUsage().heapUsed,
    independentMarkup: "passed",
  };
  console.info(JSON.stringify(output));
  if (process.env.FIX13_WRITE_ARTIFACTS === "1")
    process.stdout.write(`${JSON.stringify(output)}\n`);
  if (process.env.FIX13_WRITE_ARTIFACTS === "1") {
    const directory = "docs/evaluations/fix-13";
    await mkdir(directory, { recursive: true });
    await writeFile(`${directory}/${name}.DESIGN.md`, result.document, "utf8");
  }
}

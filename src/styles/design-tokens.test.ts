import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const tokensCss = readFileSync(new URL("./tokens.css", import.meta.url), "utf8");
const rootRoute = readFileSync(new URL("../routes/__root.tsx", import.meta.url), "utf8");

function tokenValue(token: string): string {
  const match = tokensCss.match(new RegExp(`${token}:\\s*([^;]+);`));
  const value = match?.[1];
  if (!value) {
    throw new Error(`Missing design token ${token}`);
  }
  return value.replace(/\s+/g, " ").trim();
}

describe("DESIGN.md token contract", () => {
  it("implements the approved color palette", () => {
    const colors: Record<string, string> = {
      "--color-lime-sprint": "#a3e635",
      "--color-paper-white": "#ffffff",
      "--color-cream": "#fcfff7",
      "--color-ink": "#262626",
      "--color-black-ink": "#000000",
      "--color-depth": "#303030",
      "--color-rule": "#e5e5e5",
      "--color-muted": "#525252",
      "--color-muted-gray": "#737373",
      "--color-mint-edge": "#7ee2b8",
      "--color-mint-wash": "#dcfff1",
    };

    for (const [token, value] of Object.entries(colors)) {
      expect(tokenValue(token)).toBe(value);
    }
  });

  it("implements the approved type scale and font families", () => {
    const scale: Record<string, string> = {
      "--text-caption": "14px",
      "--leading-caption": "1.14",
      "--text-body-sm": "16px",
      "--leading-body-sm": "1.25",
      "--text-body": "18px",
      "--leading-body": "1.55",
      "--text-subheading": "20px",
      "--leading-subheading": "1.5",
      "--text-heading-sm": "28px",
      "--leading-heading-sm": "1.14",
      "--tracking-heading-sm": "-0.56px",
      "--text-heading": "36px",
      "--leading-heading": "1.14",
      "--tracking-heading": "-0.18px",
      "--text-heading-lg": "48px",
      "--leading-heading-lg": "1.08",
      "--tracking-heading-lg": "-0.96px",
      "--text-display": "56px",
      "--leading-display": "1.16",
      "--tracking-display": "-0.28px",
    };

    for (const [token, value] of Object.entries(scale)) {
      expect(tokenValue(token)).toBe(value);
    }

    expect(tokenValue("--font-geist")).toMatch(/^"Geist"/);
    expect(tokenValue("--font-fraunces")).toMatch(/^"Fraunces"/);
    expect(tokenValue("--font-fraunces")).toContain("serif");
    expect(tokenValue("--font-phosphor-fill")).toMatch(/^"Phosphor-Fill"/);
    expect(tokenValue("--font-weight-regular")).toBe("400");
    expect(tokenValue("--font-weight-medium")).toBe("500");
    expect(tokenValue("--font-weight-semibold")).toBe("600");
  });

  it("loads the real Geist and Fraunces font files", () => {
    expect(rootRoute).toContain("@fontsource/geist/400.css");
    expect(rootRoute).toContain("@fontsource/geist/500.css");
    expect(rootRoute).toContain("@fontsource/geist/600.css");
    expect(rootRoute).toContain("@fontsource/fraunces/500-italic.css");
    expect(rootRoute).toContain("@fontsource/fraunces/600-italic.css");
  });

  it("implements the approved spacing, layout, radii and elevation tokens", () => {
    const tokens: Record<string, string> = {
      "--spacing-unit": "4px",
      "--spacing-4": "4px",
      "--spacing-8": "8px",
      "--spacing-12": "12px",
      "--spacing-16": "16px",
      "--spacing-20": "20px",
      "--spacing-24": "24px",
      "--spacing-28": "28px",
      "--spacing-32": "32px",
      "--spacing-36": "36px",
      "--spacing-40": "40px",
      "--spacing-56": "56px",
      "--spacing-60": "60px",
      "--spacing-64": "64px",
      "--spacing-80": "80px",
      "--spacing-120": "120px",
      "--spacing-156": "156px",
      "--page-max-width": "1200px",
      "--section-gap": "80px",
      "--card-padding": "24px",
      "--element-gap": "8px",
      "--radius-md": "4px",
      "--radius-lg": "8px",
      "--radius-full": "999px",
      "--radius-full-2": "9999px",
      "--radius-tags": "9999px",
      "--radius-cards": "8px",
      "--radius-pills": "9999px",
      "--radius-inputs": "4px",
      "--radius-buttons": "4px",
      "--shadow-subtle": "rgb(38, 38, 38) -1px 0px 0px 0px, rgb(38, 38, 38) 0px -1px 0px 0px",
      "--shadow-subtle-2": "rgb(38, 38, 38) 2px 2px 0px 0px",
      "--shadow-subtle-3": "rgb(255, 255, 255) 2px 2px 0px 0px",
      "--surface-paper-canvas": "#ffffff",
      "--surface-cream-sheet": "#fcfff7",
      "--surface-depth-block": "#303030",
      "--surface-mint-pill": "#dcfff1",
    };

    for (const [token, value] of Object.entries(tokens)) {
      expect(tokenValue(token)).toBe(value);
    }
  });
});

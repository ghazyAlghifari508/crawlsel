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

describe("Wonder design token contract", () => {
  it("implements the measured Wonder color foundation", () => {
    const colors: Record<string, string> = {
      "--color-bg": "#0d0d0d",
      "--color-bg-elevated": "#141414",
      "--color-fg": "#ffffff",
      "--color-fg-secondary": "rgba(255, 255, 255, 0.7)",
      "--color-fg-tertiary": "rgba(255, 255, 255, 0.4)",
      "--color-accent": "#bc49e9",
      "--color-surface": "#202020",
      "--color-border": "#3e3e3e",
      "--color-border-subtle": "rgba(255, 255, 255, 0.07)",
    };

    for (const [token, value] of Object.entries(colors)) {
      expect(tokenValue(token)).toBe(value);
    }
  });

  it("implements the measured type scale and font families", () => {
    const scale: Record<string, string> = {
      "--text-display": "42px",
      "--leading-display": "43.68px",
      "--tracking-display": "-1.05px",
      "--text-heading": "34px",
      "--leading-heading": "37.4px",
      "--tracking-heading": "-0.85px",
      "--text-heading-sm": "26px",
      "--leading-heading-sm": "29.9px",
      "--tracking-heading-sm": "-0.26px",
      "--text-subheading": "18px",
      "--leading-subheading": "25.2px",
      "--text-body": "16px",
      "--leading-body": "24px",
      "--text-body-sm": "14px",
      "--leading-body-sm": "21px",
      "--text-caption": "12px",
      "--leading-caption": "16px",
    };

    for (const [token, value] of Object.entries(scale)) {
      expect(tokenValue(token)).toBe(value);
    }

    expect(tokenValue("--font-sans")).toMatch(/^"Inter Variable"/);
    expect(tokenValue("--font-heading")).toMatch(/^"Uncut Sans"/);
    expect(tokenValue("--font-mono")).toMatch(/^"JetBrains Mono Variable"/);
    expect(tokenValue("--font-weight-regular")).toBe("400");
    expect(tokenValue("--font-weight-medium")).toBe("500");
    expect(tokenValue("--font-weight-semibold")).toBe("600");
  });

  it("loads the real Wonder font files", () => {
    expect(rootRoute).toContain("@fontsource-variable/inter/wght.css");
    expect(rootRoute).toContain("@fontsource-variable/jetbrains-mono/wght.css");
    expect(rootRoute).toContain("@fontsource/uncut-sans/500.css");
    expect(rootRoute).toContain("@fontsource/uncut-sans/600.css");
  });

  it("implements the measured spacing, layout, radii and motion tokens", () => {
    const tokens: Record<string, string> = {
      "--spacing-unit": "4px",
      "--spacing-4": "4px",
      "--spacing-8": "8px",
      "--spacing-12": "12px",
      "--spacing-16": "16px",
      "--spacing-24": "24px",
      "--spacing-40": "40px",
      "--page-max-width": "1280px",
      "--radius-buttons": "8px",
      "--radius-inputs": "8px",
      "--radius-cards": "10px",
      "--radius-tags": "999px",
      "--ease-standard": "cubic-bezier(0.2, 0.6, 0.2, 1)",
      "--duration-base": "200ms",
    };

    for (const [token, value] of Object.entries(tokens)) {
      expect(tokenValue(token)).toBe(value);
    }
  });
});

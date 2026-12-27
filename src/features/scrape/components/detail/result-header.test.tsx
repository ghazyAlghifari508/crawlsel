// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { copy } from "~/config/copy";
import { ResultHeader } from "./result-header";

afterEach(cleanup);

const base = {
  domain: "example.com",
  sourceUrl: "https://example.com/gallery?ref=home",
  title: null,
};

describe("ResultHeader", () => {
  it("uses the captured title and exposes one safe source URL without redundant metadata", () => {
    const { container } = render(
      <ResultHeader detail={{ ...base, title: "  Example Gallery  " }} />,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Example Gallery" })).toBeDefined();
    const link = screen.getByRole("link", {
      name: /https:\/\/example\.com\/gallery\?ref=home/,
    });
    expect(link.getAttribute("href")).toBe(base.sourceUrl);
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(container.textContent).toContain(copy.detail.opensInNewTab);
    expect(screen.queryByText("New extraction")).toBeNull();
    expect(screen.queryByText("Back to history")).toBeNull();
    expect(container.textContent).not.toMatch(/Started|Completed|Updated/);
    expect(container.querySelector("img")).toBeNull();
  });

  it("falls back to the normalized hostname until title metadata is captured", () => {
    render(<ResultHeader detail={{ ...base, domain: "  Example.COM ", title: "   " }} />);
    expect(screen.getByRole("heading", { level: 1, name: "example.com" })).toBeDefined();
    expect(screen.getByRole("link").getAttribute("href")).toBe(base.sourceUrl);
  });

  it("keeps long titles and URLs intact", () => {
    const longTitle = `A very long site title ${"x".repeat(120)}`;
    const longUrl = `https://example.com/${"segment/".repeat(25)}?query=${"a".repeat(80)}`;
    const { container } = render(
      <ResultHeader detail={{ ...base, title: longTitle, sourceUrl: longUrl }} />,
    );
    expect(screen.getByRole("heading", { level: 1, name: longTitle })).toBeDefined();
    expect(container.textContent).toContain(longUrl);
  });
});

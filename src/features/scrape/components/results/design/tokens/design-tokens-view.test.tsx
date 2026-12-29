// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildDesignModel } from "~/features/scrape/services/design/model";
import { FIXTURE } from "~/features/scrape/tests/design-fixture";
import type { ValidatedVisualEvidence } from "~/features/scrape/types/design-evidence";
import type { DesignTokenModel } from "~/features/scrape/types/design-model";
import { DesignTokensView } from "./design-tokens-view";

beforeEach(() => {
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: vi.fn(async (_text: string) => undefined) },
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function richModel(): DesignTokenModel {
  const evidence = structuredClone(FIXTURE);
  evidence.elements.push({
    selector: "main > div.card",
    role: "cta",
    text: "Pill CTA",
    width: 120,
    height: 36,
    properties: {
      "background-color": "rgba(20, 40, 200, 0.5)",
      color: "color(display-p3 1 0 0 / 0.6)",
      "border-radius": "3.35544e+07px",
      "border-top-width": "1px",
      "border-top-style": "solid",
      "border-top-color": "rgb(255, 255, 255)",
      padding: "0px 40px",
      margin: "0px",
      "font-family": '"Missing Custom Font", sans-serif',
      "font-size": "64px",
      "font-weight": "600",
      "line-height": "72px",
      "text-transform": "uppercase",
    },
  });
  return buildDesignModel(evidence);
}

describe("DesignTokensView", () => {
  it("renders unavailable state when model is null without fabricating values", () => {
    render(<DesignTokensView model={null} />);
    expect(screen.getByText("Structured design tokens are unavailable")).toBeDefined();
    expect(screen.queryByRole("heading", { name: "Colors" })).toBeNull();
  });

  it("renders measured colors, copies exact alpha value, and handles typography fidelity", async () => {
    const model = richModel();
    render(<DesignTokensView model={model} />);

    expect(screen.getByRole("heading", { name: "Colors" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Typography" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Spacing" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Border radius" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Borders and surfaces" })).toBeDefined();
    expect(screen.getAllByText("Design with intention.").length).toBeGreaterThan(0);
    expect(screen.getByText(/locally available fallback fonts/i)).toBeDefined();
    expect(screen.getAllByText(/Load status unverified/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Displayed at 48px; measured 64px/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/measurement notes/i)).toBeNull();
    expect(screen.queryByText(/measured across/i)).toBeNull();
    expect(model.measurementProvenance.elements).toBeGreaterThan(0);
    expect(screen.getByText("Outside sRGB gamut", { exact: false })).toBeDefined();
    expect(screen.getAllByText("Fully rounded").length).toBeGreaterThan(0);
    expect(screen.getAllByText("3.35544e+07px").length).toBeGreaterThan(0);
    expect(screen.getByText(/Top border sampled/i)).toBeDefined();
    expect(screen.getByText("Multi-value shorthand")).toBeDefined();

    // No elevation section when no box-shadows were measured.
    if (model.elevation.length === 0) {
      expect(screen.queryByRole("heading", { name: "Shadows and elevation" })).toBeNull();
    }

    // Static component specimens never render interactive fake buttons/inputs/forms.
    const container = screen.getByTestId("design-tokens-view");
    expect(container.querySelector(".token-footer")).toBeNull();
    expect(container.querySelector("form")).toBeNull();
    expect(container.querySelector("input[type='text']")).toBeNull();
    expect(container.querySelector(".token-component__stage button")).toBeNull();

    const writeText = navigator.clipboard.writeText as ReturnType<typeof vi.fn>;
    fireEvent.click(
      screen.getByRole("button", { name: "Copy color color(display-p3 1 0 0 / 0.6)" }),
    );
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("color(display-p3 1 0 0 / 0.6)"));
    fireEvent.click(screen.getByRole("button", { name: "Copy color rgba(20, 40, 200, 0.5)" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("rgba(20, 40, 200, 0.5)"));
  });

  it("supports progressive disclosure for large color groups and multi-capture controls", () => {
    const base = buildDesignModel(FIXTURE);
    const manyColors = Array.from({ length: 15 }, (_, index) => ({
      name: `Text ${index}`,
      value: `#00000${index.toString(16)}`,
      token: "",
      role: "Text",
      roleClass: "neutral" as const,
      group: "text" as const,
      frequency: 15 - index,
      rationale: "",
      confidence: "inferred" as const,
      userAgentDefault: false,
      variableNames: [],
      selectors: [],
    }));
    const { rerender } = render(<DesignTokensView model={{ ...base, colors: manyColors }} />);
    expect(screen.getByRole("button", { name: "Show 3 more" })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Show 3 more" }));
    expect(screen.getByRole("button", { name: "Show fewer" })).toBeDefined();

    const mobile = structuredClone(FIXTURE);
    mobile.viewport = { width: 390, height: 844 };
    mobile.colorScheme = "light";
    for (const entry of mobile.elements) {
      if (entry.role === "cta") entry.properties["border-radius"] = "18px";
    }
    const multi: ValidatedVisualEvidence = {
      ...FIXTURE,
      colorScheme: "light",
      settings: {
        viewport: "both",
        theme: "light",
        depth: "standard",
        focus: "complete",
        codeReference: "both",
      },
      additionalViews: [mobile],
    };
    rerender(<DesignTokensView model={buildDesignModel(multi)} />);
    expect(screen.getByRole("radio", { name: "Desktop" })).toBeDefined();
    expect(screen.getByRole("radio", { name: "Mobile" })).toBeDefined();
    fireEvent.click(screen.getByRole("radio", { name: "Mobile" }));
    expect(screen.getAllByText("18px").length).toBeGreaterThan(0);
  });

  it("shows empty state when a valid model contains no tokens", () => {
    const empty: DesignTokenModel = {
      ...buildDesignModel(FIXTURE),
      colors: [],
      typography: [],
      typefaces: [],
      spacing: [],
      radii: [],
      borders: [],
      surfaces: [],
      elevation: [],
      observedComponents: [],
    };
    render(<DesignTokensView model={empty} />);
    expect(screen.getByText("No design tokens captured")).toBeDefined();
  });
});

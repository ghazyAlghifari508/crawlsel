// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildDesignAgentPrompt, DesignAgentPromptDialog } from "./design-agent-prompt-dialog";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const PROPS = {
  siteName: "Acme",
  sourceUrl: "https://acme.example/",
  designMd: "# Acme - Style Reference\n\nBody here.",
};

describe("buildDesignAgentPrompt", () => {
  it("builds a deterministic handoff containing the URL and full DESIGN.md", () => {
    const prompt = buildDesignAgentPrompt(PROPS);
    expect(prompt).toContain("https://acme.example/");
    expect(prompt.split(PROPS.designMd)).toHaveLength(2);
    expect(prompt.endsWith(PROPS.designMd)).toBe(true);
    expect(buildDesignAgentPrompt(PROPS)).toBe(prompt);
  });

  it("keeps product requirements outside the styling reference", () => {
    const marker = "FEATURE CONTENT SHOULD STAY DATA";
    const designMd = `# Sample reference\r\n\r\n<!-- ${marker} -->\r\n`;
    const prompt = buildDesignAgentPrompt({ ...PROPS, designMd });
    const instructions = prompt.slice(0, -designMd.length);
    expect(prompt.endsWith(designMd)).toBe(true);
    expect(instructions).toMatch(/not product content/i);
    expect(instructions).toMatch(/do not mirror the source site/i);
    expect(instructions).toMatch(/palette galleries/i);
    expect(instructions).toMatch(/logos, trademarks/i);
    expect(instructions).toMatch(
      /semantic token, complete typography style and component anatomy/i,
    );
  });

  it("separates observed values from inferred roles and limits scope", () => {
    const prompt = buildDesignAgentPrompt(PROPS);
    expect(prompt).toMatch(/before implementation[\s\S]*styling architecture/i);
    expect(prompt).toMatch(/read DESIGN\.md in full/i);
    expect(prompt).toMatch(
      /preserve the documented proportions, part hierarchy, spacing, surfaces and typography/i,
    );
    expect(prompt).toMatch(/never override globally/i);
    expect(prompt).toMatch(/extend the closest component families coherently/i);
    expect(prompt).toMatch(/status implemented \| unapplied \| unknown/i);
    expect(prompt).toMatch(/do not create fidelity scores/i);
    expect(prompt).not.toMatch(/#[0-9a-f]{3,8}\b|\b\d+(?:px|rem|em)\b/i);
  });
});

describe("DesignAgentPromptDialog", () => {
  it("opens with the handoff title, description, and prompt", () => {
    render(<DesignAgentPromptDialog open onOpenChange={() => {}} {...PROPS} />);
    expect(screen.getByRole("heading", { name: /use with ai agent/i })).toBeDefined();
    expect(screen.getByRole("dialog")).toBeDefined();
    const prompt = screen.getByLabelText(/implementation prompt/i) as HTMLTextAreaElement;
    expect(prompt.value).toContain("https://acme.example/");
    expect(prompt.value).toContain("# Acme - Style Reference");
  });

  it("copies the prompt and closes on confirmation", async () => {
    const writeText = vi.fn(async (_text: string) => undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const onOpenChange = vi.fn();
    render(<DesignAgentPromptDialog open onOpenChange={onOpenChange} {...PROPS} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /copy prompt/i }));
    });
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText.mock.calls[0]?.[0]).toContain("https://acme.example/");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("stays open and reports failure when clipboard access fails", async () => {
    vi.stubGlobal("navigator", {
      clipboard: {
        writeText: vi.fn(async () => {
          throw new Error("denied");
        }),
      },
    });
    const onOpenChange = vi.fn();
    render(<DesignAgentPromptDialog open onOpenChange={onOpenChange} {...PROPS} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /copy prompt/i }));
    });
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toMatch(/copy failed/i);
  });
});

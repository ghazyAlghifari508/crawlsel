import { CheckIcon, CopyIcon } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import { Tooltip } from "~/components/ui/knowns/tooltip";
import { copy } from "~/config/copy";
import { copyText } from "~/features/scrape/utils/design/file-actions";

export interface CopyValueButtonProps {
  value: string;
  label?: string;
  className?: string;
}

/** Compact icon-only copy trigger used across Design tokens specimens. */
export function CopyValueButton({ value, label, className }: CopyValueButtonProps) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => clearTimeout(timer.current ?? undefined), []);

  async function handleCopy() {
    const ok = await copyText(value);
    clearTimeout(timer.current ?? undefined);
    setState(ok ? "copied" : "failed");
    timer.current = setTimeout(() => setState("idle"), 1800);
  }

  const idleLabel = label ?? copy.designResult.copyValue(value);
  const ariaLabel =
    state === "copied"
      ? copy.designResult.valueCopied(value)
      : state === "failed"
        ? copy.designResult.copyValueFailed
        : idleLabel;

  return (
    <Tooltip content={ariaLabel} side="top">
      <button
        type="button"
        className={`token-copy-btn${className ? ` ${className}` : ""}`}
        aria-label={ariaLabel}
        onClick={() => void handleCopy()}
      >
        {state === "copied" ? (
          <CheckIcon size={14} weight="bold" aria-hidden="true" />
        ) : (
          <CopyIcon size={14} weight="regular" aria-hidden="true" />
        )}
      </button>
    </Tooltip>
  );
}

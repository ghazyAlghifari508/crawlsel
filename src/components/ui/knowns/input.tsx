"use client";
/** @registry name="input" type="ui" title="Input" description="Input with sizes, prefix/suffix and an icon. Trimmed to the search surface used by the FAQ block." */

import {
  type InputHTMLAttributes,
  type ReactNode,
  type Ref,
  type RefCallback,
  useCallback,
  useRef,
} from "react";
import { cn } from "~/lib/knowns/utils";
import { SURFACE } from "./field-class";

/** The same look on a wrapper: it lights up while the input inside has focus or is invalid. */
const frameClass = cn(
  "relative flex w-full min-w-0 items-center",
  SURFACE,
  "has-[input:focus-visible]:shadow-[0_0_0_1px_color-mix(in_srgb,var(--ring)_80%,transparent),0_0_0_4px_color-mix(in_srgb,var(--ring)_18%,transparent)]",
  "has-[input[aria-invalid=true]]:shadow-[0_0_0_1px_rgb(239_68_68/0.6),0_0_0_4px_rgb(239_68_68/0.12)]",
  "has-[input:disabled]:cursor-not-allowed has-[input:disabled]:opacity-50",
);

type InputSize = "sm" | "md" | "lg";

// 28 / 32 / 36px, taller on touch screens; matches Button sizes so they line up in an InputGroup.
const SIZE: Record<InputSize, string> = {
  sm: "h-7 gap-1.5 rounded-[8px] px-2.5 text-[12.5px] [&_svg]:size-3.5 pointer-coarse:h-9",
  md: "h-[var(--spacing-32)] gap-[var(--spacing-8)] rounded-[9px] px-3 text-[13.5px] [&_svg]:size-[var(--spacing-16)] pointer-coarse:h-10",
  lg: "h-9 gap-[var(--spacing-8)] rounded-[var(--radius-inputs)] px-3.5 text-sm [&_svg]:size-[17px] pointer-coarse:h-11",
};

function assignRef<T>(r: Ref<T> | undefined, el: T | null) {
  if (typeof r === "function") r(el);
  else if (r && "current" in r) r.current = el;
}

function useMergedRef<T>(a: Ref<T> | undefined, b: Ref<T> | undefined): RefCallback<T> {
  return useCallback(
    (el: T | null) => {
      assignRef(a, el);
      assignRef(b, el);
    },
    [a, b],
  );
}

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "size" | "prefix"> {
  /** 28, 32 or 36px high (taller on touch screens). */
  size?: InputSize;
  /** Icon inside the field, on the left. */
  icon?: ReactNode;
  /** Muted text inside the field before the value, e.g. "https://". */
  prefix?: ReactNode;
  /** Muted text inside the field after the value, e.g. "USD". */
  suffix?: ReactNode;
  /** Content inside the field, on the right (a unit, a button). */
  trailing?: ReactNode;
  invalid?: boolean;
  ref?: Ref<HTMLInputElement>;
}

export function Input({
  size = "md",
  icon,
  prefix,
  suffix,
  trailing,
  invalid,
  className,
  ref,
  ...rest
}: InputProps) {
  const inner = useRef<HTMLInputElement>(null);
  const setRef = useMergedRef(inner, ref);

  return (
    <span data-slot="input" className={cn(frameClass, SIZE[size], "cursor-text", className)}>
      {icon && (
        <span aria-hidden="true" className="grid flex-none text-muted-foreground">
          {icon}
        </span>
      )}
      {prefix && (
        <span className="flex-none select-none whitespace-nowrap text-muted-foreground">
          {prefix}
        </span>
      )}
      <input
        ref={setRef}
        aria-invalid={invalid || undefined}
        className="h-full w-full min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed"
        {...rest}
      />
      {suffix && (
        <span className="flex-none select-none whitespace-nowrap text-muted-foreground">
          {suffix}
        </span>
      )}
      {trailing && (
        <span className="-mr-1.5 flex flex-none items-center text-muted-foreground">
          {trailing}
        </span>
      )}
    </span>
  );
}

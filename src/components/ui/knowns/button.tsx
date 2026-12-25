"use client";
/** @registry name="button" type="ui" title="Button" description="Button variants and sizes. Trimmed to the class helpers used by the FAQ contact action." */

import { cva } from "class-variance-authority";
import { cn, focusRing } from "~/lib/knowns/utils";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "destructive" | "quiet";
export type ButtonSize = "xs" | "sm" | "md" | "lg";

const VARIANT: Record<ButtonVariant, string> = {
  // Dark chip in light mode, light chip in dark mode, with a thin top light for depth. Reads --kn-accent (default --primary).
  primary:
    "bg-[color:var(--kn-accent,var(--primary))] text-[color:var(--kn-accent-foreground,var(--primary-foreground))] shadow-[inset_0_1px_0_rgb(255_255_255/0.14),0_1px_2px_rgb(0_0_0/0.14),0_2px_6px_-2px_rgb(0_0_0/0.18)] not-disabled:hover:bg-[color:var(--kn-accent,var(--primary))]/90 disabled:bg-transparent disabled:text-foreground disabled:shadow-[0_0_0_1px_var(--border)]",
  // Card chip with a hairline ring and a whisper of shadow.
  secondary:
    "bg-card text-foreground shadow-[0_0_0_1px_var(--border),0_1px_2px_rgb(0_0_0/0.05)] not-disabled:hover:bg-[color-mix(in_srgb,var(--muted)_55%,var(--card))]",
  ghost:
    "text-muted-foreground not-disabled:hover:bg-[color-mix(in_srgb,var(--muted)_70%,transparent)] not-disabled:hover:text-foreground",
  // Soft red with a faint ring: serious without shouting.
  destructive:
    "bg-red-500/[0.08] text-red-700 shadow-[0_0_0_1px_rgb(239_68_68/0.16)] not-disabled:hover:bg-red-500/[0.13]",
  // Inline text action ("Show more", "Add back"): no chip, no lift, just muted ink that brightens.
  quiet: "text-muted-foreground not-disabled:hover:text-foreground",
};

// 24 / 28 / 32 / 36px high with generous side padding; taller on touch screens.
const SIZE: Record<ButtonSize, string> = {
  xs: "h-6 gap-1 rounded-[7px] px-[var(--spacing-8)] text-[12px] [&_svg]:size-3.5 pointer-coarse:h-[var(--spacing-32)]",
  sm: "h-7 gap-1.5 rounded-[8px] px-3 text-[12.5px] [&_svg]:size-3.5 pointer-coarse:h-9",
  md: "h-[var(--spacing-32)] gap-[var(--spacing-8)] rounded-[var(--radius-buttons)] px-3.5 text-[13.5px] [&_svg]:size-[var(--spacing-16)] pointer-coarse:h-10",
  lg: "h-9 gap-[var(--spacing-8)] rounded-[var(--radius-buttons)] px-4.5 text-sm [&_svg]:size-[17px] pointer-coarse:h-11",
};
const SQUARE: Record<ButtonSize, string> = {
  xs: "w-6 px-0 pointer-coarse:w-[var(--spacing-32)]",
  sm: "w-7 px-0 pointer-coarse:w-9",
  md: "w-[var(--spacing-32)] px-0 pointer-coarse:w-10",
  lg: "w-9 px-0 pointer-coarse:w-11",
};

// Quiet buttons sit in running text: no fixed height, just a hair of padding for the focus ring.
const QUIET_SIZE: Record<ButtonSize, string> = {
  xs: "gap-1 rounded-[5px] px-0.5 text-[12px] [&_svg]:size-3",
  sm: "gap-1 rounded-[5px] px-0.5 text-[12.5px] [&_svg]:size-3.5",
  md: "gap-1.5 rounded-[6px] px-0.5 text-[13.5px] [&_svg]:size-[var(--spacing-16)]",
  lg: "gap-1.5 rounded-[6px] px-0.5 text-sm [&_svg]:size-[17px]",
};

const SIZES = ["xs", "sm", "md", "lg"] as const;
const CHIPS = ["primary", "secondary", "ghost", "destructive"] as const;

/**
 * The button look as a cva map: add a variant of your own here (a `brand` entry under `variant`) and use
 * it through buttonClass. The primary variant takes its colour from `--kn-accent` (default `--primary`).
 */
const buttonVariants = cva(
  [
    "inline-flex flex-none cursor-pointer items-center justify-center overflow-hidden font-medium tracking-[0.005em] whitespace-nowrap select-none",
    "transition-[background-color,color,box-shadow,scale] duration-[var(--kn-dur-fast,120ms)] ease-[var(--kn-ease-out,cubic-bezier(.22,1,.36,1))]",
    "disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:flex-none",
    focusRing,
  ],
  {
    variants: {
      variant: VARIANT,
      size: { xs: "", sm: "", md: "", lg: "" },
      square: { true: "", false: "" },
    },
    compoundVariants: [
      // Chips shrink a touch while pressed (a button is clicked all day: no hover lift); quiet buttons do not.
      {
        variant: [...CHIPS],
        class: "not-disabled:active:scale-[.97] motion-reduce:transform-none",
      },
      ...SIZES.flatMap((size) => [
        { variant: [...CHIPS], size, class: SIZE[size] },
        { variant: "quiet" as const, size, class: QUIET_SIZE[size] },
        { variant: [...CHIPS], size, square: true, class: SQUARE[size] },
      ]),
    ],
    defaultVariants: { variant: "primary", size: "md", square: false },
  },
);

/** Classes for the button look, e.g. on a link: `<a className={buttonClass("secondary")}>`. */
export function buttonClass(
  variant: ButtonVariant = "primary",
  size: ButtonSize = "md",
  square = false,
  className?: string,
) {
  return cn(buttonVariants({ variant, size, square }), className);
}

import { createElement, type ReactNode } from "react";
import { cn } from "~/lib/knowns/utils";

export type EmptyStateVariant = "standard" | "compact";

/**
 * Shared composition for first-time, filtered, and subsection empty states.
 * Callers provide only the parts their context needs.
 */
export function EmptyState({
  variant = "standard",
  className,
  children,
}: {
  variant?: EmptyStateVariant;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn("empty-state", `empty-state--${variant}`, className)}
      data-empty-state={variant}
    >
      {children}
    </div>
  );
}

/** Decorative illustration or icon; the adjacent title carries the meaning. */
export function EmptyStateMedia({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("empty-state__media", className)} aria-hidden="true">
      {children}
    </div>
  );
}

/** Compact empty subsections can pass `as="p"` when a heading would add noise. */
export function EmptyStateTitle({
  as = "h2",
  className,
  children,
}: {
  as?: "h2" | "h3" | "h4" | "p";
  className?: string;
  children: ReactNode;
}) {
  return createElement(as, { className: cn("empty-state__title", className) }, children);
}

export function EmptyStateDescription({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return <p className={cn("empty-state__description", className)}>{children}</p>;
}

export function EmptyStateActions({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return <div className={cn("empty-state__actions", className)}>{children}</div>;
}

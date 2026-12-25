"use client";
/** @registry name="marketing-core" type="ui" title="Marketing core" description="Section heading and action button used by the FAQ block." */

import type { ReactNode } from "react";
import { cn } from "~/lib/knowns/utils";
import { buttonClass } from "../../button";
import type { MarketingAction } from "./marketing-utils";

/**
 * The heading every marketing section shares: a title and a lead, left or centred.
 * Adapted to the Crawlsel landing hierarchy (section-title / section-lead).
 */
export function SectionHeading({
  id,
  title,
  lead,
  align = "center",
  as: Tag = "h2",
  className,
}: {
  id?: string;
  title?: ReactNode;
  lead?: ReactNode;
  align?: "start" | "center";
  as?: "h1" | "h2" | "h3";
  className?: string;
}) {
  if (!title && !lead) return null;
  return (
    <div
      className={cn(
        "flex flex-col gap-[var(--spacing-16)]",
        align === "center"
          ? "mx-auto max-w-[720px] items-center text-center"
          : "items-start text-left",
        className,
      )}
    >
      {title && (
        <Tag id={id} className="section-title text-balance">
          {title}
        </Tag>
      )}
      {lead && <p className="section-lead mt-0 text-pretty">{lead}</p>}
    </div>
  );
}

/** A CTA as a link (href) or a button, in our Button look. */
export function ActionButton({
  action,
  variant = "primary",
  size = "lg",
  className,
}: {
  action: MarketingAction;
  variant?: "primary" | "secondary" | "ghost";
  size?: "md" | "lg";
  className?: string;
}) {
  const cls = buttonClass(variant, size, false, className);
  if (action.href)
    return (
      <a
        href={action.href}
        onClick={action.onClick}
        target={action.external ? "_blank" : undefined}
        rel={action.external ? "noreferrer" : undefined}
        className={cls}
        {...action.attrs}
      >
        {action.label}
      </a>
    );
  return (
    <button type="button" onClick={action.onClick} className={cls} {...action.attrs}>
      {action.label}
    </button>
  );
}

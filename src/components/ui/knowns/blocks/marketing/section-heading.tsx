"use client";
/** @registry name="marketing-core" type="ui" title="Marketing core" description="Centered section heading used by the FAQ block." */

import type { ReactNode } from "react";
import { cn } from "~/lib/knowns/utils";

/** The centered heading every FAQ section shares. */
export function SectionHeading({
  id,
  title,
  className,
}: {
  id?: string;
  title?: ReactNode;
  className?: string;
}) {
  if (!title) return null;
  return (
    <div className={cn("mx-auto max-w-[720px] text-center", className)}>
      <h2 id={id} className="section-title text-balance">
        {title}
      </h2>
    </div>
  );
}

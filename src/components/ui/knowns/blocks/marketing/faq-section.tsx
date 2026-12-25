"use client";
/** @registry name="faq-section" type="block" title="FAQ section" description="A centered heading and a stacked accordion of questions, built on the Knowns Accordion." */

/**
 * A site FAQ: a centered heading and the Knowns Accordion. All questions start collapsed and one
 * opens at a time. Item ids stay stable and unique for anchors and accessibility.
 */
import type { ReactNode } from "react";
import { cn } from "~/lib/knowns/utils";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "../../accordion";
import { faqId } from "./marketing-2b-utils";
import { SectionHeading } from "./section-heading";

export interface FaqItem {
  /** Stable anchor id. Default: a slug of the question. */
  id?: string;
  question: string;
  answer: ReactNode;
}

export interface FaqSectionProps {
  items: FaqItem[];
  title?: ReactNode;
  /** Prefix for the heading and question anchors, e.g. "faq-" makes #faq-refunds. Default "faq-". */
  idPrefix?: string;
  className?: string;
}

export function FaqSection({
  items,
  title = "Frequently asked questions",
  idPrefix = "faq-",
  className,
}: FaqSectionProps) {
  const headingId = title ? `${idPrefix}heading` : undefined;
  return (
    <section
      data-slot="faq-section"
      aria-labelledby={headingId}
      className={cn(
        "faq-section mx-auto w-full max-w-[var(--faq-max-width)] px-[var(--faq-gutter)] py-[var(--spacing-64)] sm:px-[var(--faq-gutter-wide)] sm:py-[var(--spacing-80)]",
        className,
      )}
    >
      <div className="mx-auto flex max-w-[var(--faq-content-max-width)] flex-col gap-[var(--spacing-32)]">
        <SectionHeading id={headingId} title={title} />
        <Accordion type="single" collapsible className="border-t border-[color:var(--border)]">
          {items.map((it) => {
            const id = faqId(it);
            return (
              <div key={id} id={`${idPrefix}${id}`} className="scroll-mt-[96px]">
                <AccordionItem value={id}>
                  <AccordionTrigger>{it.question}</AccordionTrigger>
                  <AccordionContent>{it.answer}</AccordionContent>
                </AccordionItem>
              </div>
            );
          })}
        </Accordion>
      </div>
    </section>
  );
}

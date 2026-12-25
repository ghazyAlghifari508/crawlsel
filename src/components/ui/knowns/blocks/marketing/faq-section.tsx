"use client";
/** @registry name="faq-section" type="block" title="FAQ section" description="Questions in an accordion with topic chips, accent-insensitive search, copyable #question-id deep links, and a Still have questions card. Stacked, split or columns layout." */

/**
 * A site FAQ: heading and lead, category chips, search, the Knowns Accordion, a "Still have questions?"
 * card, and deep links: #question-id opens that question (on load and when the hash changes), and each
 * question has a copy-link button.
 */
import { type ReactNode, useEffect, useId, useMemo, useState } from "react";
import { cn, focusRing, writeClipboard } from "~/lib/knowns/utils";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "../../accordion";
import { Input } from "../../input";
import { faqCategories, faqFromHash, faqId, filterFaq } from "./marketing-2b-utils";
import type { MarketingAction } from "./marketing-utils";
import { ActionButton, SectionHeading } from "./section-heading";

export interface FaqItem {
  /** Anchor for deep links. Default: a slug of the question. */
  id?: string;
  question: string;
  answer: ReactNode;
  /** Plain text of the answer, for search when `answer` is not a string. */
  answerText?: string;
  category?: string;
}

export interface FaqSectionProps {
  items: FaqItem[];
  title?: ReactNode;
  lead?: ReactNode;
  /** Category chips, in order. Default: the categories found in `items`. Pass [] to hide them. */
  categories?: string[];
  /** Search box above the questions. Default true. */
  search?: boolean;
  /** Prefix for question anchors, e.g. "faq-" makes #faq-refunds. Default none. */
  idPrefix?: string;
  /** Questions open at first (ids). */
  defaultOpen?: string[];
  /** The optional help card. Default false; pass a title, text or action to show it. */
  contact?: { title?: ReactNode; text?: ReactNode; action?: MarketingAction } | false;
  /**
   * "stacked": one column of collapsible questions (default). "split": heading and contact card on the left,
   * questions on the right from 820px. "columns": every answer visible in two columns, for short FAQs; no search or chips.
   */
  layout?: "stacked" | "split" | "columns";
  className?: string;
}

export function FaqSection({
  items,
  title = "Frequently asked questions",
  lead,
  categories,
  search = true,
  idPrefix = "",
  defaultOpen = [],
  contact = false,
  layout = "stacked",
  className,
}: FaqSectionProps) {
  const headingId = useId();
  const cats = categories ?? faqCategories(items);
  const [cat, setCat] = useState("all");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string[]>(defaultOpen);
  const [copied, setCopied] = useState<string | null>(null);
  const searchable = useMemo(
    () =>
      items.map((it) => ({
        ...it,
        answerText: it.answerText ?? (typeof it.answer === "string" ? it.answer : ""),
      })),
    [items],
  );
  const shown = filterFaq(searchable, { category: cat, query: q });

  // Deep link: #id opens the question, clears filters so it is visible, and scrolls to it.
  useEffect(() => {
    const apply = () => {
      const id = faqFromHash(location.hash, items, idPrefix);
      if (!id) return;
      setCat("all");
      setQ("");
      setOpen((o) => (o.includes(id) ? o : [...o, id]));
      requestAnimationFrame(() =>
        document.getElementById(`${idPrefix}${id}`)?.scrollIntoView({
          block: "start",
          behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
        }),
      );
    };
    apply();
    addEventListener("hashchange", apply);
    return () => removeEventListener("hashchange", apply);
  }, [items, idPrefix]);

  const copyLink = async (id: string) => {
    try {
      const url = new URL(location.href);
      url.hash = `${idPrefix}${id}`;
      await writeClipboard(url.toString());
      setCopied(id);
      setTimeout(() => setCopied((c) => (c === id ? null : c)), 1600);
    } catch {
      /* clipboard blocked */
    }
  };

  const heading = (
    <SectionHeading
      id={headingId}
      title={title}
      lead={lead}
      align={layout === "split" ? "start" : "center"}
    />
  );
  const card =
    contact !== false && (contact.title || contact.text || contact.action) ? (
      <div className="flex flex-col gap-3 rounded-[var(--radius-cards)] border border-border bg-card p-5 sm:flex-row sm:items-center sm:justify-between">
        {(contact.title || contact.text) && (
          <div>
            {contact.title && <p className="text-[15px] font-medium">{contact.title}</p>}
            {contact.text && (
              <p className="mt-1 text-[14px] text-muted-foreground">{contact.text}</p>
            )}
          </div>
        )}
        {contact.action && (
          <ActionButton
            action={contact.action}
            variant="secondary"
            size="md"
            className="flex-none"
          />
        )}
      </div>
    ) : null;

  const list = (
    <div className="flex min-w-0 flex-col gap-[var(--spacing-16)]">
      {(search || cats.length > 0) && (
        <div className="flex flex-col gap-3">
          {search && (
            <Input
              type="search"
              size="lg"
              aria-label="Search questions"
              placeholder="Search questions"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              icon={
                <svg
                  viewBox="0 0 16 16"
                  className="size-[var(--spacing-16)]"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  aria-hidden
                >
                  <circle cx="7" cy="7" r="4.5" />
                  <path d="m10.5 10.5 3 3" />
                </svg>
              }
            />
          )}
          {cats.length > 0 && (
            // biome-ignore lint/a11y/useSemanticElements: a set of toggle buttons, not form fields; a fieldset with a visually hidden legend collapses in the flex layout.
            <div
              role="group"
              aria-label="Filter by topic"
              className="flex min-w-0 flex-wrap gap-[var(--spacing-8)]"
            >
              {["all", ...cats].map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={cat === c}
                  onClick={() => setCat(c)}
                  className={cn(
                    "h-[var(--spacing-32)] flex-none rounded-full px-3 text-[13px] transition-colors duration-(--kn-dur-fast) ease-(--kn-ease-out) pointer-coarse:h-[var(--spacing-40)] motion-reduce:transition-none",
                    cat === c
                      ? "bg-foreground text-background"
                      : "shadow-[0_0_0_1px_color-mix(in_srgb,var(--foreground)_14%,transparent)] bg-card text-muted-foreground hover:text-foreground",
                    focusRing,
                  )}
                >
                  {c === "all" ? "All" : c}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <p className="sr-only" aria-live="polite">
        {q || cat !== "all" ? `${shown.length} question${shown.length === 1 ? "" : "s"} shown` : ""}
      </p>
      {shown.length === 0 ? (
        <div className="py-[var(--spacing-32)] text-center text-[14px] text-muted-foreground">
          No matching questions.{" "}
          <button
            type="button"
            className={cn(
              "rounded-[4px] font-medium text-foreground underline-offset-2 hover:underline",
              focusRing,
            )}
            onClick={() => {
              setQ("");
              setCat("all");
            }}
          >
            Show all
          </button>
        </div>
      ) : (
        <div>
          <Accordion
            type="multiple"
            value={open}
            onValueChange={(value) => setOpen(Array.isArray(value) ? value : [value])}
            className="border-t border-[color:var(--border)]"
          >
            {shown.map((it) => {
              const id = faqId(it);
              return (
                <div key={id} id={`${idPrefix}${id}`} className="scroll-mt-[96px]">
                  <AccordionItem value={id}>
                    <AccordionTrigger>{it.question}</AccordionTrigger>
                    <AccordionContent>
                      {it.answer}
                      {/*
                       * The link to this question sits at the end of its open answer: in the trigger row it stood next to the chevron
                       * and read as a second toggle. A button cannot go inside the trigger button, so it lives here, quiet, on every pointer.
                       */}
                      <button
                        type="button"
                        onClick={() => copyLink(id)}
                        aria-label={copied === id ? "Link copied" : `Copy link to "${it.question}"`}
                        className={cn(
                          "mt-3 flex w-fit items-center gap-[var(--spacing-8)] rounded-md text-[13px] text-muted-foreground transition-colors duration-(--kn-dur-fast) ease-(--kn-ease-out) hover:text-foreground motion-reduce:transition-none",
                          focusRing,
                        )}
                      >
                        {copied === id ? (
                          <svg
                            viewBox="0 0 16 16"
                            className="size-3.5"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden
                          >
                            <path d="m3.5 8.5 3 3 6-7" />
                          </svg>
                        ) : (
                          <svg
                            viewBox="0 0 16 16"
                            className="size-3.5"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.5"
                            strokeLinecap="round"
                            aria-hidden
                          >
                            <path d="M6.8 9.2a2.6 2.6 0 0 0 3.7 0l2.2-2.2a2.6 2.6 0 0 0-3.7-3.7l-.8.8M9.2 6.8a2.6 2.6 0 0 0-3.7 0L3.3 9a2.6 2.6 0 0 0 3.7 3.7l.8-.8" />
                          </svg>
                        )}
                        <span aria-hidden="true">
                          {copied === id ? "Link copied" : "Copy link"}
                        </span>
                      </button>
                    </AccordionContent>
                  </AccordionItem>
                </div>
              );
            })}
          </Accordion>
        </div>
      )}
    </div>
  );

  return (
    <section
      data-slot="faq-section"
      aria-labelledby={headingId}
      className={cn(
        "@container mx-auto w-full max-w-[var(--page-max-width)] px-[var(--spacing-20)] py-[var(--spacing-80)] sm:px-[var(--spacing-40)]",
        className,
      )}
    >
      {layout === "columns" ? (
        <div className="flex flex-col gap-[var(--spacing-48)]">
          {heading}
          <dl className="grid gap-x-[var(--spacing-48)] gap-y-[var(--spacing-32)] @[720px]:grid-cols-2">
            {items.map((it) => {
              const id = faqId(it);
              return (
                <div
                  key={id}
                  id={`${idPrefix}${id}`}
                  className="flex scroll-mt-[96px] flex-col gap-[var(--spacing-8)]"
                >
                  <dt className="text-[16px] font-medium">{it.question}</dt>
                  <dd className="text-[15px] leading-relaxed text-muted-foreground">{it.answer}</dd>
                </div>
              );
            })}
          </dl>
          {card}
        </div>
      ) : layout === "split" ? (
        <div className="grid gap-x-[var(--spacing-48)] gap-y-[var(--spacing-32)] @[820px]:grid-cols-[minmax(0,1fr)_minmax(0,1.8fr)]">
          <div className="flex flex-col gap-6">
            {heading}
            <div className="hidden @[820px]:block">{card}</div>
          </div>
          {list}
          <div className="@[820px]:hidden">{card}</div>
        </div>
      ) : (
        <div className="mx-auto flex max-w-[960px] flex-col gap-[var(--spacing-32)]">
          {heading}
          {list}
          {card}
        </div>
      )}
    </section>
  );
}

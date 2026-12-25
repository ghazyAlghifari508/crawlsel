/** @registry name="marketing-2b-core" type="ui" title="Marketing 2b core" description="Pure FAQ helpers: filter, ids and hash links." */

/**
 * Pure helpers for the FAQ Section: filtering, stable ids and deep links. No React.
 */

export interface FaqLike {
  id?: string;
  question: string;
  /** Plain text of the answer for search (answers can be rich). */
  answerText?: string;
  category?: string;
}

const stripMarks = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** URL-safe id for a question: its own id, else a slug of the question. */
export const faqId = (it: Pick<FaqLike, "id" | "question">) =>
  it.id ??
  stripMarks(it.question.toLowerCase())
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);

/** Questions in a category ("all" for every one) whose question or answer has every word of the query. */
export function filterFaq<T extends FaqLike>(
  items: T[],
  o: { category?: string; query?: string },
): T[] {
  const words = stripMarks(o.query ?? "")
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  return items.filter((it) => {
    if (o.category && o.category !== "all" && it.category !== o.category) return false;
    if (!words.length) return true;
    const hay = stripMarks(`${it.question} ${it.answerText ?? ""}`).toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

/** Categories in first-seen order. */
export const faqCategories = (items: FaqLike[]) => [
  ...new Set(items.map((i) => i.category).filter((c): c is string => !!c)),
];

/** The question a URL hash points at ("#refunds" or "#faq-refunds"), or null. */
export function faqFromHash(
  hash: string,
  items: Pick<FaqLike, "id" | "question">[],
  prefix = "",
): string | null {
  let h: string;
  try {
    h = decodeURIComponent(hash.replace(/^#/, ""));
  } catch {
    return null;
  }
  if (!h) return null;
  const want = prefix && h.startsWith(prefix) ? h.slice(prefix.length) : h;
  return items.map(faqId).find((id) => id === want) ?? null;
}

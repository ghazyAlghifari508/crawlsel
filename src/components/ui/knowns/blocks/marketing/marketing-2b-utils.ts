/** @registry name="marketing-2b-core" type="ui" title="Marketing 2b core" description="Pure FAQ id helper." */

/**
 * Pure helper for the FAQ Section: stable ids. No React.
 */

interface FaqLike {
  id?: string;
  question: string;
}

/** URL-safe id for a question: its own id, else a slug of the question. */
export const faqId = (it: Pick<FaqLike, "id" | "question">) =>
  it.id ??
  it.question
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);

import { PageContainer } from "~/components/ui/page-container";
import { LANDING_FAQ } from "../content";

/** Short product FAQ: auth, credits, scope and network policy, nothing invented. */
export function LandingFaq() {
  return (
    <section className="landing-faq" aria-labelledby="landing-faq-title">
      <PageContainer>
        <h2 id="landing-faq-title" className="section-title">
          Questions, answered plainly.
        </h2>
        <div className="landing-faq__list">
          {LANDING_FAQ.map((item) => (
            <details key={item.question} className="landing-faq__item">
              <summary>{item.question}</summary>
              <p>{item.answer}</p>
            </details>
          ))}
        </div>
      </PageContainer>
    </section>
  );
}

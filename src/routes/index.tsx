import { ArrowRightIcon } from "@phosphor-icons/react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Topographic } from "~/components/brand/topographic";
import { PageContainer } from "~/components/ui/page-container";
import { copy } from "~/config/copy";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: copy.home.metaTitle },
      { name: "description", content: copy.home.metaDescription },
    ],
  }),
  component: HomePage,
});

function HomePage() {
  return (
    <section className="hero">
      <Topographic />
      <PageContainer>
        <div className="hero__content">
          <p className="eyebrow">{copy.home.eyebrow}</p>
          <h1 className="type-display">
            {copy.home.headlineLead} <em className="type-emphasis">{copy.home.headlineEmphasis}</em>{" "}
            {copy.home.headlineTail}
          </h1>
          <p className="type-body hero__subhead">{copy.home.subhead}</p>
          <div className="hero__actions">
            <Link to="/scrape" className="button-primary">
              {copy.home.cta}
              <ArrowRightIcon size={16} weight="bold" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </PageContainer>
    </section>
  );
}

import { createFileRoute } from "@tanstack/react-router";
import { Topographic } from "~/components/brand/topographic";
import { Callout } from "~/components/ui/callout";
import { PageContainer } from "~/components/ui/page-container";
import { copy } from "~/config/copy";

export const Route = createFileRoute("/scrape/")({
  head: () => ({
    meta: [
      { title: copy.workspace.metaTitle },
      { name: "description", content: copy.workspace.metaDescription },
    ],
  }),
  component: WorkspacePage,
});

function WorkspacePage() {
  return (
    <section className="workspace-hero">
      <Topographic />
      <PageContainer>
        <div className="workspace-hero__content">
          <p className="eyebrow">{copy.workspace.eyebrow}</p>
          <h1 className="type-heading-lg">
            {copy.workspace.headingLead}{" "}
            <em className="type-emphasis">{copy.workspace.headingEmphasis}</em>{" "}
            {copy.workspace.headingTail}
          </h1>
          <p className="type-body workspace-hero__lead">{copy.workspace.lead}</p>
        </div>
        <div className="workspace-hero__notice">
          <Callout title={copy.workspace.placeholderTitle}>
            {copy.workspace.placeholderBody}
          </Callout>
        </div>
      </PageContainer>
    </section>
  );
}

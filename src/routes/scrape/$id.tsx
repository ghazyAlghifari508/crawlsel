import { createFileRoute } from "@tanstack/react-router";
import { copy } from "~/config/copy";
import { DetailView } from "~/features/scrape/components/detail/detail-view";
import { SignInNotice } from "~/features/scrape/components/shared/sign-in-notice";
import { loadScrapeDetail } from "~/features/scrape/services/server/loaders";

export const Route = createFileRoute("/scrape/$id")({
  head: () => ({
    meta: [
      { title: copy.detail.metaTitle },
      { name: "description", content: "Inspect one Crawlsel extraction and its results." },
    ],
  }),
  loader: async ({ params }) => loadScrapeDetail({ data: params.id }),
  component: DetailPage,
});

function DetailPage() {
  const loaded = Route.useLoaderData();
  if (loaded.kind === "unauthenticated") return <SignInNotice />;
  if (loaded.kind === "not_found") return <DetailNotFound />;
  return <DetailView initial={loaded.detail} />;
}

function DetailNotFound() {
  return (
    <section className="not-found">
      <p className="eyebrow">404</p>
      <h1 className="type-heading-lg">{copy.detail.notFoundTitle}</h1>
      <p className="type-body">{copy.detail.notFoundBody}</p>
    </section>
  );
}

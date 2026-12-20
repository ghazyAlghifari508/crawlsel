import type { ScrapeDetail } from "~/features/scrape/services/read/detail";
import { DesignResultView } from "../results/design/design-result-view";
import { HtmlResultView } from "../results/html/html-result-view";
import { ImagesResultView } from "../results/images/images-result-view";

/**
 * Where mode-specific result views attach. Generate DESIGN.md, Scrape HTML and
 * Scrape Images are implemented here; stored partial image rows stay visible
 * for failed image runs so genuine failure evidence and metrics are shown.
 */
export function ResultBoundary({
  detail,
  downloadHref,
  onRefresh,
}: {
  detail: ScrapeDetail;
  downloadHref: (artifactId: string) => string;
  onRefresh?: () => Promise<unknown>;
}) {
  if (
    detail.mode === "images" &&
    (detail.status === "completed" || (detail.status === "failed" && detail.images.length > 0))
  ) {
    return <ImagesResultView detail={detail} />;
  }
  if (detail.status !== "completed") return null;
  if (detail.mode === "html") {
    return <HtmlResultView detail={detail} />;
  }
  if (detail.mode === "design") {
    return <DesignResultView detail={detail} onRefresh={onRefresh} />;
  }
  return (
    <section className="result" aria-labelledby="result-title">
      <h2 id="result-title" className="result__title">
        Result
      </h2>
      <p className="result__note">
        The {detail.mode} result view is implemented in a later phase.
        {detail.document ? " A DESIGN.md document was stored for this extraction." : ""}
      </p>
      {detail.artifacts.length > 0 ? (
        <div className="result__artifacts">
          <h3 className="result__subtitle">Stored artifacts</h3>
          <ul className="artifact-list">
            {detail.artifacts.map((artifact) => (
              <li key={artifact.id} className="artifact">
                <span className="artifact__kind">{artifact.kind}</span>
                <span className="artifact__meta">
                  {artifact.contentType} · {Math.max(1, Math.round(artifact.byteLength / 1024))} KB
                </span>
                <a className="artifact__action" href={downloadHref(artifact.id)} download>
                  Download
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

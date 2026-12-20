import type { ScrapeDetail } from "~/features/scrape/services/read/detail";
import { HtmlResultView } from "../results/html/html-result-view";

/**
 * Where mode-specific result views attach. Scrape HTML is implemented here;
 * the remaining modes render only what actually exists - the stored artifact
 * listing - and never a fabricated result.
 */
export function ResultBoundary({
  detail,
  downloadHref,
}: {
  detail: ScrapeDetail;
  downloadHref: (artifactId: string) => string;
}) {
  if (detail.status !== "completed") return null;
  if (detail.mode === "html") {
    return <HtmlResultView detail={detail} />;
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

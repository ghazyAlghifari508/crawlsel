import { Popover } from "~/components/ui/knowns/popover";
import { copy } from "~/config/copy";
import type { ScrapeImageDetail } from "~/features/scrape/types/detail";
import { classifyImageFailureCode, hostnameFromUrl } from "~/features/scrape/utils/images/failures";
import { imageFilenameFromUrl } from "./image-result-asset";

function UnavailableImage({ image }: { image: ScrapeImageDetail }) {
  const category = classifyImageFailureCode(image.failureCode, image.httpStatus);
  const host = hostnameFromUrl(image.url);
  const name = imageFilenameFromUrl(image.url) ?? copy.imagesResult.embeddedImage;
  const canOpen = host !== null && category !== "security_rejected";
  return (
    <li className="images-unavailable__item">
      {canOpen ? (
        <a
          className="images-unavailable__name"
          href={image.url}
          target="_blank"
          rel="noreferrer"
          aria-label={`${copy.imagesResult.openOriginal}: ${name}`}
        >
          {name}
        </a>
      ) : (
        <span className="images-unavailable__name">{name}</span>
      )}
      <span className="images-unavailable__reason">
        {host ? `${host} · ` : null}
        {copy.imagesResult.unavailableReasons[category]}
      </span>
    </li>
  );
}

/**
 * Compact count of relevant images that could not be delivered, with the
 * affected files and plain reasons one click away. Names never include query
 * parameters because those can carry signatures or identifiers.
 */
export function UnavailableImages({
  failedImages,
  limitedCount,
  hasSaved,
}: {
  failedImages: readonly ScrapeImageDetail[];
  limitedCount: number;
  hasSaved: boolean;
}) {
  const total = failedImages.length + limitedCount;
  if (total === 0) return null;
  return (
    <Popover
      side="bottom"
      align="start"
      aria-label={copy.imagesResult.unavailableTitle}
      className="images-unavailable__popover"
      trigger={
        <button type="button" className="images-unavailable__trigger">
          {hasSaved
            ? copy.imagesResult.unavailableCount(total)
            : copy.imagesResult.unavailableOnlyCount(total)}
        </button>
      }
    >
      {failedImages.length > 0 ? (
        <>
          <p className="images-unavailable__body">
            {copy.imagesResult.unavailableBody(failedImages.length, hasSaved)}
          </p>
          <ul className="images-unavailable__list">
            {failedImages.map((image) => (
              <UnavailableImage key={image.id} image={image} />
            ))}
          </ul>
        </>
      ) : null}
      {limitedCount > 0 ? (
        <p className="images-unavailable__body">{copy.imagesResult.limitedNote(limitedCount)}</p>
      ) : null}
    </Popover>
  );
}

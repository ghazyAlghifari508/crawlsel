import { copy } from "~/config/copy";

export function SkipLink() {
  return (
    <a className="skip-link" href="#main-content">
      {copy.skipToContent}
    </a>
  );
}

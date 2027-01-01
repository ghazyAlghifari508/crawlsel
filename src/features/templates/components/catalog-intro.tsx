import { templatesCopy } from "~/config/copy-templates";

/** Centered catalog introduction; shared by the page and its pending state. */
export function TemplateCatalogIntro() {
  return (
    <header className="templates-page__intro">
      <h1 id="templates-heading" className="templates-page__title">
        {templatesCopy.intro.heading}
      </h1>
      <p className="templates-page__lead">{templatesCopy.intro.lead}</p>
    </header>
  );
}

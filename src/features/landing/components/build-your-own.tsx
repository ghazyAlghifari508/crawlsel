import { PageContainer } from "~/components/ui/page-container";
import { BuildDesign } from "./build-design";
import { BuildRecreate } from "./build-recreate";
import { BuildStructure } from "./build-structure";
import { BUILD_COLUMNS } from "./build-your-own-data";

/**
 * Landing section that follows UI-05: extracted references become the
 * visitor's own interface, design direction and multi-page project.
 */
export function BuildYourOwn() {
  return (
    <section className="build-your-own" aria-labelledby="build-your-own-title">
      <PageContainer width="wide">
        <header className="build-your-own__head">
          <h2 id="build-your-own-title" className="build-your-own__title">
            <span className="build-your-own__title-line">Start with a reference.</span>
            <span className="build-your-own__title-line">
              Build something of <span className="build-your-own__accent">your own.</span>
            </span>
          </h2>
        </header>

        <div className="build-your-own__grid">
          {BUILD_COLUMNS.map((column) => (
            <article key={column.id} className="build-your-own__column">
              <div className="build-your-own__illustration">
                {column.id === "recreate" ? <BuildRecreate /> : null}
                {column.id === "design" ? <BuildDesign /> : null}
                {column.id === "structure" ? <BuildStructure /> : null}
              </div>
              <div className="build-your-own__copy">
                <h3 className="build-your-own__column-title">{column.title}</h3>
                <p className="build-your-own__column-desc">{column.description}</p>
              </div>
            </article>
          ))}
        </div>
      </PageContainer>
    </section>
  );
}

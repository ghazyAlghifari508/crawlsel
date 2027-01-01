import type { CatalogTemplate } from "~/features/templates/types/catalog";
import { TemplateCatalogItem } from "./catalog-item";

/** Responsive thumbnail grid: three columns on desktop, two, then one. */
export function TemplateCatalogGrid({ items }: { items: CatalogTemplate[] }) {
  return (
    <ul className="templates-grid">
      {items.map((template, index) => (
        <TemplateCatalogItem key={template.id} template={template} eager={index < 3} />
      ))}
    </ul>
  );
}

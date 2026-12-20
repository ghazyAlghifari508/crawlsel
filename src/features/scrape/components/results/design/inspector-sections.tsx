import { copy } from "~/config/copy";
import type { DesignInspectorModel } from "~/features/scrape/utils/design/md-inspector";

export function InspectorSection({
  id,
  label,
  description,
  children,
}: {
  id: string;
  label: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} aria-label={label} className="design-inspector__section">
      <h3 className="design-inspector__section-title">{label}</h3>
      {description ? <p className="design-inspector__description">{description}</p> : null}
      <div className="design-inspector__section-body">{children}</div>
    </section>
  );
}

export function themeLabel(theme: DesignInspectorModel["theme"]): string | null {
  if (theme === "light") return copy.designResult.lightTheme;
  if (theme === "dark") return copy.designResult.darkTheme;
  return null;
}

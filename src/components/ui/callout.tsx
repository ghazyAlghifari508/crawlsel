import { InfoIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";

interface CalloutProps {
  title: string;
  children: ReactNode;
}

export function Callout({ title, children }: CalloutProps) {
  return (
    <aside className="callout">
      <InfoIcon size={20} weight="regular" className="callout__icon" aria-hidden="true" />
      <div>
        <p className="callout__title">{title}</p>
        <p className="callout__body">{children}</p>
      </div>
    </aside>
  );
}

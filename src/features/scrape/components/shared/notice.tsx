import { InfoIcon, WarningCircleIcon } from "@phosphor-icons/react";

export type NoticeTone = "info" | "error";

/** One inline notice component; never a duplicate loading or status indicator. */
export function Notice({
  tone = "info",
  title,
  children,
}: {
  tone?: NoticeTone;
  title?: string;
  children: React.ReactNode;
}) {
  const Icon = tone === "error" ? WarningCircleIcon : InfoIcon;
  return (
    <div className={`notice notice--${tone}`} role={tone === "error" ? "alert" : "status"}>
      <Icon size={18} weight="regular" aria-hidden="true" className="notice__icon" />
      <div>
        {title ? <p className="notice__title">{title}</p> : null}
        <p className="notice__body">{children}</p>
      </div>
    </div>
  );
}

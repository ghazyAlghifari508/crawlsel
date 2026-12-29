import { BrandLogo } from "./brand-logo";

/**
 * Minimal workspace loading state: only the approved Crawlsel mark, centered
 * in its available content area, with one visually hidden status label.
 */
export function BrandLoading({ label, className }: { label: string; className?: string }) {
  return (
    <div
      className={className ? `workspace-loading ${className}` : "workspace-loading"}
      role="status"
      aria-live="polite"
    >
      <BrandLogo size={40} label="" className="workspace-loading__logo" />
      <span className="visually-hidden">{label}</span>
    </div>
  );
}

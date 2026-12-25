import type { ReactNode } from "react";

/** `wide` is the landing page content boundary; application pages keep the default. */
export type PageContainerWidth = "default" | "wide";

export function PageContainer({
  children,
  width = "default",
}: {
  children: ReactNode;
  width?: PageContainerWidth;
}) {
  return (
    <div className={width === "wide" ? "page-container page-container--wide" : "page-container"}>
      {children}
    </div>
  );
}

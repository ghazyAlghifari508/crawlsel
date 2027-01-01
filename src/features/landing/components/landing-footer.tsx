import { useNavigate } from "@tanstack/react-router";
import type { MouseEvent } from "react";
import { BrandLogo } from "~/components/brand/brand-logo";
import type { FooterLinkColumn } from "~/components/ui/knowns/blocks/marketing/footer-parts";
import { FooterWordmark } from "~/components/ui/knowns/blocks/marketing/footer-wordmark";
import { publicConfig } from "~/config/public";

/**
 * UI-12: Knowns UI FooterWordmark wired to the real Crawlsel destinations.
 * Product lists the four public destinations; Resources stays two anchored
 * links. No socials or legal documents exist yet, so both arrays stay empty
 * rather than inventing links.
 */
const FOOTER_GROUPS: FooterLinkColumn[] = [
  {
    title: "Product",
    links: [
      { label: "Workspace", href: "/scrape" },
      { label: "Inspiration", href: "/inspiration" },
      { label: "Templates", href: "/templates" },
      { label: "Pricing", href: "/pricing" },
    ],
  },
  {
    title: "Resources",
    links: [
      { label: "Features", href: "/#features" },
      { label: "FAQ", href: "/#faq" },
    ],
  },
];

export function LandingFooter() {
  const navigate = useNavigate();

  function handleNavigate(href: string, event: MouseEvent<HTMLAnchorElement>) {
    switch (href) {
      case "/":
        if (window.location.pathname === "/") return;
        event.preventDefault();
        void navigate({ to: "/" });
        return;
      case "/scrape":
        event.preventDefault();
        void navigate({ to: "/scrape" });
        return;
      case "/pricing":
        event.preventDefault();
        void navigate({ to: "/pricing" });
        return;
      case "/inspiration":
        event.preventDefault();
        void navigate({ to: "/inspiration" });
        return;
      case "/templates":
        event.preventDefault();
        void navigate({ to: "/templates" });
        return;
      case "/#features":
        event.preventDefault();
        void navigate({ to: "/", hash: "features" });
        return;
      case "/#faq":
        event.preventDefault();
        void navigate({ to: "/", hash: "faq" });
        return;
      default:
        return;
    }
  }

  return (
    <FooterWordmark
      word={publicConfig.appName}
      brand={<BrandLogo size={24} showWordmark />}
      tagline="Website extraction for designers and developers."
      groups={FOOTER_GROUPS}
      socials={[]}
      copyright="© 2026 Crawlsel"
      legal={[]}
      fill={0.98}
      onNavigate={handleNavigate}
    />
  );
}

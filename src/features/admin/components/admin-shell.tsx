import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { PageContainer } from "~/components/ui/page-container";
import { Notice } from "~/features/scrape/components/shared/notice";

export function AdminForbiddenView() {
  return (
    <section className="billing-page">
      <PageContainer>
        <div className="route-state">
          <Notice tone="error" title="403 — Administrator access required">
            Your signed-in account does not have administrator privileges for this section.
          </Notice>
          <div className="route-state__actions">
            <Link to="/account" className="button-secondary">
              Back to Account
            </Link>
            <Link to="/scrape" className="button-primary">
              Open Workspace
            </Link>
          </div>
        </div>
      </PageContainer>
    </section>
  );
}

export function AdminShell({ adminEmail, children }: { adminEmail: string; children: ReactNode }) {
  return (
    <section className="billing-page">
      <PageContainer>
        <header className="billing-hero" style={{ marginBottom: "24px" }}>
          <p className="eyebrow">Operations &amp; Billing Administration</p>
          <h1 className="type-heading-lg">
            Crawlsel <em className="type-emphasis">Admin</em> Console
          </h1>
          <p
            className="type-caption"
            style={{ color: "var(--color-fg-secondary)", marginTop: "8px" }}
          >
            Signed in as verified administrator {adminEmail}
          </p>
        </header>

        <nav className="billing-summary-bar" aria-label="Admin navigation">
          <div className="billing-summary-bar__meta">
            <Link to="/admin" className="inline-link">
              Overview
            </Link>
            <Link to="/admin/users" className="inline-link">
              Users
            </Link>
            <Link to="/admin/payments" className="inline-link">
              Payments
            </Link>
            <Link to="/admin/jobs" className="inline-link">
              Extraction Jobs
            </Link>
          </div>
          <Link to="/account" className="button-ghost">
            Exit Admin
          </Link>
        </nav>

        {children}
      </PageContainer>
    </section>
  );
}

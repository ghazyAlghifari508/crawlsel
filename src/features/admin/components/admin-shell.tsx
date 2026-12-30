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
            <Link to="/settings" className="button-secondary">
              Back to Settings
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
        <header className="billing-hero admin-hero">
          <h1 className="type-heading-lg">Admin console</h1>
          <p className="admin-hero__meta">
            Operations and billing administration · signed in as {adminEmail}
          </p>
        </header>

        <nav className="billing-summary-bar admin-nav" aria-label="Admin navigation">
          <div className="billing-summary-bar__meta admin-nav__links">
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
              Extraction jobs
            </Link>
          </div>
          <Link to="/settings" className="button-ghost">
            Exit admin
          </Link>
        </nav>

        {children}
      </PageContainer>
    </section>
  );
}

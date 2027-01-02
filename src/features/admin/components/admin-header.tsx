import { Link, useLocation } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { Fragment } from "react";
import { SidebarTrigger } from "~/components/ui/knowns/blocks/sidebar/sidebar";

export interface AdminBreadcrumb {
  label: string;
  to?: "/admin" | "/admin/users" | "/admin/payments" | "/admin/jobs" | "/admin/templates";
}

export function resolveAdminBreadcrumbs(pathname: string): AdminBreadcrumb[] {
  if (pathname === "/admin/users" || pathname === "/admin/users/") {
    return [{ label: "Admin", to: "/admin" }, { label: "Users" }];
  }
  if (pathname.startsWith("/admin/users/")) {
    return [
      { label: "Admin", to: "/admin" },
      { label: "Users", to: "/admin/users" },
      { label: "Account details" },
    ];
  }
  if (pathname === "/admin/payments" || pathname.startsWith("/admin/payments/")) {
    return [{ label: "Admin", to: "/admin" }, { label: "Payments" }];
  }
  if (pathname === "/admin/jobs" || pathname.startsWith("/admin/jobs/")) {
    return [{ label: "Admin", to: "/admin" }, { label: "Extraction jobs" }];
  }
  if (pathname === "/admin/templates" || pathname === "/admin/templates/") {
    return [{ label: "Admin", to: "/admin" }, { label: "Templates" }];
  }
  if (pathname === "/admin/templates/new" || pathname === "/admin/templates/new/") {
    return [
      { label: "Admin", to: "/admin" },
      { label: "Templates", to: "/admin/templates" },
      { label: "New template" },
    ];
  }
  if (pathname.startsWith("/admin/templates/creating/")) {
    return [
      { label: "Admin", to: "/admin" },
      { label: "Templates", to: "/admin/templates" },
      { label: "Creating template" },
    ];
  }
  if (pathname.startsWith("/admin/templates/") && pathname.endsWith("/review")) {
    return [
      { label: "Admin", to: "/admin" },
      { label: "Templates", to: "/admin/templates" },
      { label: "Review design" },
    ];
  }
  if (pathname.startsWith("/admin/templates/") && pathname.endsWith("/preview")) {
    return [
      { label: "Admin", to: "/admin" },
      { label: "Templates", to: "/admin/templates" },
      { label: "Preview" },
    ];
  }
  if (pathname.startsWith("/admin/templates/")) {
    return [
      { label: "Admin", to: "/admin" },
      { label: "Templates", to: "/admin/templates" },
      { label: "Edit template" },
    ];
  }
  return [{ label: "Admin", to: "/admin" }, { label: "Overview" }];
}

/** Shared minimal 56px administrative top bar with sidebar toggle and breadcrumb. */
export function AdminHeader() {
  const { pathname } = useLocation();
  const crumbs = resolveAdminBreadcrumbs(pathname);

  return (
    <header className="admin-header">
      <SidebarTrigger
        className="admin-header__trigger"
        label="Open admin navigation"
        labels={{ collapse: "Collapse admin sidebar", expand: "Expand admin sidebar" }}
      />
      <nav aria-label="Breadcrumb" className="admin-breadcrumb">
        <ol className="admin-breadcrumb__list">
          {crumbs.map((crumb, index) => {
            const isLast = index === crumbs.length - 1;
            return (
              <Fragment key={`${crumb.label}-${crumb.to ?? "current"}`}>
                {index > 0 ? (
                  <li className="admin-breadcrumb__separator" aria-hidden="true">
                    <ChevronRight size={14} strokeWidth={1.75} />
                  </li>
                ) : null}
                <li className="admin-breadcrumb__item">
                  {crumb.to && !isLast ? (
                    <Link to={crumb.to} className="admin-breadcrumb__link">
                      {crumb.label}
                    </Link>
                  ) : (
                    <span
                      className={isLast ? "admin-breadcrumb__current" : "admin-breadcrumb__label"}
                      aria-current={isLast ? "page" : undefined}
                    >
                      {crumb.label}
                    </span>
                  )}
                </li>
              </Fragment>
            );
          })}
        </ol>
      </nav>
    </header>
  );
}

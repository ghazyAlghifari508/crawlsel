import { Link, useNavigate } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import {
  EmptyState,
  EmptyStateActions,
  EmptyStateDescription,
  EmptyStateTitle,
} from "~/components/ui/empty-state";
import type { AdminUserListItem } from "~/features/admin/types";
import type { PlanId } from "~/features/billing/catalog";
import { formatUtc } from "./admin-format";

export function AdminUsersView({
  users,
  initialSearch,
  initialPlan,
}: {
  users: AdminUserListItem[];
  initialSearch?: string;
  initialPlan?: PlanId;
}) {
  const navigate = useNavigate();
  const [search, setSearch] = useState(initialSearch ?? "");
  const [plan, setPlan] = useState<string>(initialPlan ?? "");
  const activeFilters = Boolean((initialSearch ?? "").trim() || initialPlan);

  function clearFilters() {
    setSearch("");
    setPlan("");
    void navigate({ to: "/admin/users", search: {} });
  }

  function applyFilter(event: FormEvent) {
    event.preventDefault();
    void navigate({
      to: "/admin/users",
      search: {
        ...(search.trim() ? { search: search.trim() } : {}),
        ...(plan ? { plan: plan as PlanId } : {}),
      },
    });
  }

  return (
    <div className="billing-section admin-section">
      <form
        onSubmit={applyFilter}
        className="billing-summary-bar admin-toolbar"
        aria-label="Filter users"
      >
        <div className="billing-summary-bar__meta">
          <input
            aria-label="Search users by email or name"
            className="field"
            placeholder="Search email or name..."
            value={search}
            onChange={(e) => setSearch(e.currentTarget.value)}
          />
          <select
            aria-label="Filter by plan"
            className="field"
            value={plan}
            onChange={(e) => setPlan(e.currentTarget.value)}
          >
            <option value="">All plans</option>
            <option value="free">Free</option>
            <option value="pro">Pro</option>
            <option value="max">Max</option>
          </select>
        </div>
        <button type="submit" className="button-secondary">
          Apply filter
        </button>
      </form>

      {users.length === 0 ? (
        <EmptyState variant="compact">
          <EmptyStateTitle as="h2">
            {activeFilters ? "No matching user accounts" : "No user accounts yet"}
          </EmptyStateTitle>
          <EmptyStateDescription>
            {activeFilters
              ? "Try a different search query or plan filter."
              : "Registered accounts will appear here."}
          </EmptyStateDescription>
          {activeFilters ? (
            <EmptyStateActions>
              <button
                type="button"
                className="button-secondary button--small"
                onClick={clearFilters}
              >
                Clear filters
              </button>
            </EmptyStateActions>
          ) : null}
        </EmptyState>
      ) : (
        <div className="billing-table-wrap">
          <table className="billing-table">
            <thead>
              <tr>
                <th>User</th>
                <th>Plan</th>
                <th>Available Credits</th>
                <th>Used / Reserved</th>
                <th>Period End (UTC)</th>
                <th>Inspect</th>
              </tr>
            </thead>
            <tbody>
              {users.map((item) => (
                <tr key={item.id}>
                  <td>
                    <div>
                      <strong>{item.email}</strong> {item.isAdmin ? "(Admin)" : ""}
                    </div>
                    <div className="pricing-card__note">{item.name}</div>
                  </td>
                  <td>
                    <span className="status-pill status-pill--positive">
                      {item.activePlan?.toUpperCase() ?? "NONE"}
                    </span>
                  </td>
                  <td>{item.availableCredits.toLocaleString("en-US")}</td>
                  <td>
                    {item.consumedCredits.toLocaleString("en-US")} /{" "}
                    {item.reservedCredits.toLocaleString("en-US")}
                  </td>
                  <td>{formatUtc(item.periodEnd)}</td>
                  <td>
                    <Link
                      to="/admin/users/$userId"
                      params={{ userId: item.id }}
                      className="inline-link"
                    >
                      Manage credits
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

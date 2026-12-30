import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { MoreHorizontal, Search, Users as UsersIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Menu, type MenuItem } from "~/components/ui/knowns/menu";
import type { AdminPage as AdminPageData, AdminUserListItem } from "~/features/admin/types";
import type { PlanId } from "~/features/billing/catalog";
import { AdminAvatar } from "./admin-avatar";
import { formatPlanLabel, formatShortUtcDate, formatUtcTime } from "./admin-format";
import {
  AdminEmptyState,
  AdminFilterToolbar,
  AdminPage,
  AdminPageHeader,
  AdminPagination,
  AdminTableSkeleton,
  AdminTableSurface,
} from "./admin-page";

export function AdminUsersView({
  data,
  initialSearch,
  initialPlan,
}: {
  data: AdminPageData<AdminUserListItem>;
  initialSearch?: string;
  initialPlan?: PlanId;
}) {
  const navigate = useNavigate();
  const loading = useRouterState({
    select: (state) =>
      state.status === "pending" && state.location.pathname.startsWith("/admin/users"),
  });
  const [search, setSearch] = useState(initialSearch ?? "");
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const activeFilters = Boolean((initialSearch ?? "").trim() || initialPlan);

  useEffect(() => {
    setSearch(initialSearch ?? "");
  }, [initialSearch]);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  function updateQuery(next: { search?: string; plan?: PlanId; page?: number }) {
    const cleanSearch = next.search?.trim();
    void navigate({
      to: "/admin/users",
      search: {
        ...(cleanSearch ? { search: cleanSearch } : {}),
        ...(next.plan ? { plan: next.plan } : {}),
        ...(next.page && next.page > 1 ? { page: next.page } : {}),
      },
    });
  }

  function handleSearchChange(value: string) {
    setSearch(value);
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      updateQuery({ search: value, plan: initialPlan, page: 1 });
    }, 300);
  }

  function handlePlanChange(value: string) {
    clearTimeout(timerRef.current);
    const plan = value === "free" || value === "pro" || value === "max" ? value : undefined;
    updateQuery({ search, plan, page: 1 });
  }

  function clearFilters() {
    clearTimeout(timerRef.current);
    setSearch("");
    void navigate({ to: "/admin/users", search: {} });
  }

  const totalLabel = `${data.total.toLocaleString("en-US")} registered ${data.total === 1 ? "user" : "users"}`;

  return (
    <AdminPage>
      <AdminPageHeader title="Users" meta={totalLabel} />

      <AdminFilterToolbar label="Filter users">
        <div className="admin-search">
          <Search size={16} strokeWidth={1.75} className="admin-search__icon" aria-hidden="true" />
          <input
            type="search"
            aria-label="Search users by name or email"
            className="field admin-search__input"
            placeholder="Search by name or email..."
            value={search}
            onChange={(event) => handleSearchChange(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                clearTimeout(timerRef.current);
                updateQuery({ search, plan: initialPlan, page: 1 });
              }
            }}
          />
        </div>
        <select
          aria-label="Filter by plan"
          className="field admin-select"
          value={initialPlan ?? ""}
          onChange={(event) => handlePlanChange(event.currentTarget.value)}
        >
          <option value="">All plans</option>
          <option value="free">Free</option>
          <option value="pro">Pro</option>
          <option value="max">Max</option>
        </select>
        {activeFilters && (loading || data.items.length > 0) ? (
          <button type="button" className="button-ghost" onClick={clearFilters}>
            Clear filters
          </button>
        ) : null}
      </AdminFilterToolbar>

      <AdminTableSurface>
        <table className="admin-table">
          <thead>
            <tr>
              <th scope="col">User</th>
              <th scope="col">Plan</th>
              <th scope="col" className="admin-col-num">
                Available credits
              </th>
              <th scope="col" className="admin-col-num admin-col-optional">
                Used / reserved
              </th>
              <th scope="col" className="admin-col-date admin-col-optional">
                Period end
              </th>
              <th scope="col" className="admin-col-actions">
                <span className="visually-hidden">Actions</span>
              </th>
            </tr>
          </thead>
          {loading ? (
            <AdminTableSkeleton columns={6} rows={Math.min(Math.max(data.items.length, 3), 6)} />
          ) : data.items.length > 0 ? (
            <tbody>
              {data.items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <div className="admin-user-cell">
                      <AdminAvatar
                        name={item.name}
                        email={item.email}
                        image={item.image}
                        size="md"
                      />
                      <div className="admin-user-cell__copy">
                        <Link
                          to="/admin/users/$userId"
                          params={{ userId: item.id }}
                          className="admin-cell-primary admin-subtle-link admin-truncate"
                          title={item.name || item.email}
                        >
                          {item.name || item.email}
                          {item.isAdmin ? (
                            <span className="admin-inline-meta"> · Admin</span>
                          ) : null}
                        </Link>
                        <span className="admin-cell-secondary admin-truncate" title={item.email}>
                          {item.email}
                        </span>
                      </div>
                    </div>
                  </td>
                  <td>{formatPlanLabel(item.activePlan)}</td>
                  <td className="admin-col-num admin-tabular">
                    {item.availableCredits.toLocaleString("en-US")}
                  </td>
                  <td className="admin-col-num admin-tabular admin-col-optional">
                    {item.consumedCredits.toLocaleString("en-US")} /{" "}
                    {item.reservedCredits.toLocaleString("en-US")}
                  </td>
                  <td className="admin-col-date admin-col-optional">
                    {item.periodEnd ? (
                      <>
                        <span className="admin-cell-primary">
                          {formatShortUtcDate(item.periodEnd)}
                        </span>
                        <span className="admin-cell-secondary">
                          {formatUtcTime(item.periodEnd)}
                        </span>
                      </>
                    ) : (
                      <span className="admin-muted">—</span>
                    )}
                  </td>
                  <td className="admin-col-actions">
                    <UserRowMenu userId={item.id} email={item.email} />
                  </td>
                </tr>
              ))}
            </tbody>
          ) : null}
        </table>
        {!loading && data.items.length === 0 ? (
          data.hasAny ? (
            <AdminEmptyState
              media={<Search size={20} strokeWidth={1.75} />}
              title="No matching results"
              description="Try a different search or change your filters."
              action={
                <button type="button" className="button-secondary" onClick={clearFilters}>
                  Clear filters
                </button>
              }
            />
          ) : (
            <AdminEmptyState
              media={<UsersIcon size={20} strokeWidth={1.75} />}
              title="No users yet"
              description="Registered accounts will appear here."
            />
          )
        ) : null}
      </AdminTableSurface>

      <AdminPagination
        page={data.page}
        pageSize={data.pageSize}
        total={data.total}
        pageCount={data.pageCount}
        itemLabel={data.total === 1 ? "user" : "users"}
        pending={loading}
        onPageChange={(page) => updateQuery({ search: initialSearch, plan: initialPlan, page })}
      />
    </AdminPage>
  );
}

function UserRowMenu({ userId, email }: { userId: string; email: string }) {
  const navigate = useNavigate();
  const items: MenuItem[] = [
    {
      id: "manage-credits",
      label: "Manage credits",
      href: `/admin/users/${encodeURIComponent(userId)}`,
    },
  ];

  return (
    <Menu
      aria-label={`Actions for ${email}`}
      align="end"
      side="bottom"
      width={180}
      items={items}
      trigger={
        <button type="button" className="admin-icon-btn" aria-label={`Actions for ${email}`}>
          <MoreHorizontal size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
      }
      onSelect={(_, event) => {
        event.preventDefault();
        void navigate({ to: "/admin/users/$userId", params: { userId } });
      }}
    />
  );
}

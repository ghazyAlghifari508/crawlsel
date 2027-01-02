import { useNavigate, useRouter, useRouterState } from "@tanstack/react-router";
import { Plus, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  AdminFilterToolbar,
  AdminPage,
  AdminPageHeader,
  AdminPagination,
} from "~/features/admin/components/admin-page";
import { Notice } from "~/features/scrape/components/shared/notice";
import { TYPE_LABELS, templateCategoryLabel } from "~/features/templates/components/labels";
import type { PublicationIssue } from "~/features/templates/services/errors";
import type { AdminTemplate, AdminTemplatePage } from "~/features/templates/types/admin";
import type { TemplateCreationIntentSummary } from "~/features/templates/types/creation";
import {
  TEMPLATE_CATEGORIES,
  TEMPLATE_STATUSES,
  TEMPLATE_TYPES,
  type TemplateCategory,
  type TemplateStatus,
  type TemplateType,
} from "~/features/templates/types/template";
import { ActiveCreationsSection } from "./active-creations-section";
import { apiChangeTemplateStatus, TemplateAdminApiError } from "./admin-template-api";
import { TEMPLATE_STATUS_LABELS } from "./admin-template-utils";
import { AdminTemplatesTable } from "./admin-templates-table";
import {
  DeleteTemplateDialog,
  PublishTemplateDialog,
  UnpublishTemplateDialog,
} from "./template-lifecycle-dialogs";
import type { TemplateLifecycleActionType } from "./template-row-menu";
import { TemplateTypeDialog } from "./template-type-dialog";

type LifecycleTarget = { action: TemplateLifecycleActionType; template: AdminTemplate };

export function AdminTemplatesView({
  data,
  activeCreations = [],
  initialType,
  initialStatus,
  initialCategory,
  initialSearch,
}: {
  data: AdminTemplatePage;
  activeCreations?: readonly TemplateCreationIntentSummary[];
  initialType?: TemplateType;
  initialStatus?: TemplateStatus;
  initialCategory?: TemplateCategory;
  initialSearch?: string;
}) {
  const navigate = useNavigate();
  const router = useRouter();
  const loading = useRouterState({
    select: (state) => state.status === "pending" && state.location.pathname === "/admin/templates",
  });

  const [search, setSearch] = useState(initialSearch ?? "");
  const [typeDialogOpen, setTypeDialogOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<LifecycleTarget | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionIssues, setActionIssues] = useState<PublicationIssue[]>([]);
  const [notice, setNotice] = useState<{ tone: "info" | "error"; text: string } | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const busyRef = useRef(false);

  const activeFilters = Boolean(
    initialType || initialStatus || initialCategory || (initialSearch ?? "").trim(),
  );

  useEffect(() => {
    setSearch(initialSearch ?? "");
  }, [initialSearch]);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  function updateQuery(next: {
    type?: TemplateType;
    status?: TemplateStatus;
    category?: TemplateCategory;
    search?: string;
    page?: number;
  }) {
    const cleanSearch = next.search?.trim();
    void navigate({
      to: "/admin/templates",
      search: {
        ...(next.type ? { type: next.type } : {}),
        ...(next.status ? { status: next.status } : {}),
        ...(next.category ? { category: next.category } : {}),
        ...(cleanSearch ? { search: cleanSearch } : {}),
        ...(next.page && next.page > 1 ? { page: next.page } : {}),
      },
    });
  }

  function handleSearchChange(value: string) {
    setSearch(value);
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      updateQuery({
        type: initialType,
        status: initialStatus,
        category: initialCategory,
        search: value,
        page: 1,
      });
    }, 300);
  }

  function clearFilters() {
    clearTimeout(timerRef.current);
    setSearch("");
    void navigate({ to: "/admin/templates", search: {} });
  }

  async function confirmLifecycle() {
    if (!pendingAction || busyRef.current) return;
    busyRef.current = true;
    setActionBusy(true);
    setActionError(null);
    setActionIssues([]);
    try {
      await apiChangeTemplateStatus(pendingAction.template.id, {
        action: pendingAction.action,
        expectedUpdatedAt: new Date(pendingAction.template.updatedAt).toISOString(),
      });
      const past =
        pendingAction.action === "publish"
          ? "published"
          : pendingAction.action === "unpublish"
            ? "unpublished"
            : "deleted";
      setNotice({ tone: "info", text: `${pendingAction.template.name} ${past}.` });
      setPendingAction(null);
      await router.invalidate();
    } catch (error) {
      if (error instanceof TemplateAdminApiError) {
        setActionError(error.message);
        setActionIssues(error.issues);
      } else {
        setActionError("The action could not be completed. Please try again.");
      }
    } finally {
      busyRef.current = false;
      setActionBusy(false);
    }
  }

  const totalLabel = `${data.total.toLocaleString("en-US")} ${data.total === 1 ? "template" : "templates"}`;

  return (
    <AdminPage>
      <AdminPageHeader
        title="Templates"
        meta={totalLabel}
        actions={
          <button type="button" className="button-primary" onClick={() => setTypeDialogOpen(true)}>
            <Plus size={16} strokeWidth={2} aria-hidden="true" />
            New template
          </button>
        }
      />

      {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}

      <div className="admin-tpl-type-tabs" role="tablist" aria-label="Filter by template type">
        <button
          type="button"
          role="tab"
          aria-selected={!initialType}
          className={
            !initialType ? "admin-tpl-type-tab admin-tpl-type-tab--active" : "admin-tpl-type-tab"
          }
          onClick={() =>
            updateQuery({
              type: undefined,
              status: initialStatus,
              category: initialCategory,
              search,
              page: 1,
            })
          }
        >
          All
        </button>
        {TEMPLATE_TYPES.map((type) => (
          <button
            key={type}
            type="button"
            role="tab"
            aria-selected={initialType === type}
            className={
              initialType === type
                ? "admin-tpl-type-tab admin-tpl-type-tab--active"
                : "admin-tpl-type-tab"
            }
            onClick={() =>
              updateQuery({
                type,
                status: initialStatus,
                category: initialCategory,
                search,
                page: 1,
              })
            }
          >
            {TYPE_LABELS[type]}
          </button>
        ))}
      </div>

      <AdminFilterToolbar label="Filter templates">
        <div className="admin-search">
          <Search size={16} strokeWidth={1.75} className="admin-search__icon" aria-hidden="true" />
          <input
            type="search"
            aria-label="Search templates by name or slug"
            className="field admin-search__input"
            placeholder="Search templates..."
            value={search}
            onChange={(event) => handleSearchChange(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                clearTimeout(timerRef.current);
                updateQuery({
                  type: initialType,
                  status: initialStatus,
                  category: initialCategory,
                  search,
                  page: 1,
                });
              }
            }}
          />
        </div>
        <select
          aria-label="Filter by status"
          className="field admin-select"
          value={initialStatus ?? ""}
          onChange={(event) => {
            const status = TEMPLATE_STATUSES.find((item) => item === event.currentTarget.value);
            updateQuery({ type: initialType, status, category: initialCategory, search, page: 1 });
          }}
        >
          <option value="">All statuses</option>
          {TEMPLATE_STATUSES.map((status) => (
            <option key={status} value={status}>
              {TEMPLATE_STATUS_LABELS[status]}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by category"
          className="field admin-select"
          value={initialCategory ?? ""}
          onChange={(event) => {
            const category = TEMPLATE_CATEGORIES.find((item) => item === event.currentTarget.value);
            updateQuery({ type: initialType, status: initialStatus, category, search, page: 1 });
          }}
        >
          <option value="">All categories</option>
          {TEMPLATE_CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {templateCategoryLabel(category)}
            </option>
          ))}
        </select>
        {activeFilters && (loading || data.items.length > 0) ? (
          <button type="button" className="button-ghost" onClick={clearFilters}>
            Clear filters
          </button>
        ) : null}
      </AdminFilterToolbar>

      <ActiveCreationsSection items={activeCreations} />

      <AdminTemplatesTable
        data={data}
        loading={loading}
        onClearFilters={clearFilters}
        onNewTemplate={() => setTypeDialogOpen(true)}
        onLifecycle={(action, template) => {
          setActionError(null);
          setActionIssues([]);
          setPendingAction({ action, template });
        }}
      />

      <AdminPagination
        page={data.page}
        pageSize={data.pageSize}
        total={data.total}
        pageCount={data.pageCount}
        itemLabel={data.total === 1 ? "template" : "templates"}
        pending={loading}
        onPageChange={(page) =>
          updateQuery({
            type: initialType,
            status: initialStatus,
            category: initialCategory,
            search: initialSearch,
            page,
          })
        }
      />

      <TemplateTypeDialog
        open={typeDialogOpen}
        onClose={() => setTypeDialogOpen(false)}
        onSelect={(type) => {
          setTypeDialogOpen(false);
          void navigate({ to: "/admin/templates/new", search: { type } });
        }}
        onImported={(templateId, intentId, completed) => {
          setTypeDialogOpen(false);
          if (completed && templateId) {
            void navigate({
              to: "/admin/templates/$templateId/edit",
              params: { templateId },
            });
            return;
          }
          void navigate({
            to: "/admin/templates/creating/$intentId",
            params: { intentId },
          });
        }}
        onExtractionStarted={(intentId) => {
          setTypeDialogOpen(false);
          void navigate({
            to: "/admin/templates/creating/$intentId",
            params: { intentId },
          });
        }}
      />
      <PublishTemplateDialog
        open={pendingAction?.action === "publish"}
        templateName={pendingAction?.template.name ?? ""}
        busy={actionBusy}
        error={actionError}
        issues={actionIssues}
        onClose={() => {
          if (!actionBusy) setPendingAction(null);
        }}
        onConfirm={() => void confirmLifecycle()}
      />
      <UnpublishTemplateDialog
        open={pendingAction?.action === "unpublish"}
        templateName={pendingAction?.template.name ?? ""}
        busy={actionBusy}
        error={actionError}
        onClose={() => {
          if (!actionBusy) setPendingAction(null);
        }}
        onConfirm={() => void confirmLifecycle()}
      />
      <DeleteTemplateDialog
        open={pendingAction?.action === "delete"}
        templateName={pendingAction?.template.name ?? ""}
        busy={actionBusy}
        error={actionError}
        onClose={() => {
          if (!actionBusy) setPendingAction(null);
        }}
        onConfirm={() => void confirmLifecycle()}
      />
    </AdminPage>
  );
}

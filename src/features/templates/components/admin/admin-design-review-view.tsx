import { Link, useRouter } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { useState } from "react";
import { AdminPage } from "~/features/admin/components/admin-page";
import { Notice } from "~/features/scrape/components/shared/notice";
import { TemplateSourceViewer } from "~/features/templates/components/detail/source-viewer";
import type { AdminDesignReviewWorkspaceData } from "~/features/templates/services/admin-workspace";
import type { DesignReviewOverrides } from "~/features/templates/types/design-review";
import { apiSaveDesignReview } from "./admin-template-api";
import { DesignReviewList } from "./design-review-list";
import {
  applyReviewReset,
  applyReviewSave,
  type ReviewEditTarget,
  type ReviewTab,
} from "./review-edit-types";
import { TemplateReviewEditDialog } from "./template-review-edit-dialog";

export function AdminDesignReviewView({ data }: { data: AdminDesignReviewWorkspaceData }) {
  const router = useRouter();
  const isPublished = data.template.status === "published";
  const designData = data.designData?.schemaVersion === 2 ? data.designData : null;
  const [overrides, setOverrides] = useState<DesignReviewOverrides>(
    () => data.summary.review?.overrides ?? {},
  );
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ tone: "info" | "error"; title: string } | null>(null);
  const [editTarget, setEditTarget] = useState<ReviewEditTarget | null>(null);

  const allTabs: Array<{ id: ReviewTab; label: string; count: number }> = [
    { id: "colors", label: "Colors", count: designData?.colors?.entries.length ?? 0 },
    { id: "typography", label: "Typography", count: designData?.typography?.scale.length ?? 0 },
    { id: "spacing", label: "Spacing", count: designData?.spacing?.scale.length ?? 0 },
    { id: "shapes", label: "Shapes", count: designData?.shapes?.radii.length ?? 0 },
    {
      id: "surfaces",
      label: "Surfaces",
      count:
        (designData?.surfaces?.surfaces.length ?? 0) +
        (designData?.surfaces?.elevation.length ?? 0),
    },
    { id: "components", label: "Components", count: designData?.components?.length ?? 0 },
    { id: "conflicts", label: "Conflicts", count: data.summary.conflicts.length },
  ];
  const tabs = allTabs.filter((tab) => tab.count > 0);

  const [activeTab, setActiveTab] = useState<ReviewTab>(tabs[0]?.id ?? "colors");

  async function saveReview() {
    if (saving || !dirty || isPublished) return;
    setSaving(true);
    setNotice(null);
    try {
      await apiSaveDesignReview(data.template.id, overrides);
      setDirty(false);
      setNotice({ tone: "info", title: "Review saved. Original DESIGN.md was not modified." });
      await router.invalidate();
    } catch (error) {
      setNotice({
        tone: "error",
        title: error instanceof Error ? error.message : "Could not save review.",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <AdminPage>
      <div className="admin-tpl-editor-bar">
        <div className="admin-tpl-editor-bar__title-group">
          <Link
            to="/admin/templates/$templateId/edit"
            params={{ templateId: data.template.id }}
            className="admin-back-link"
          >
            <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />
            Template editor
          </Link>
          <h1 className="admin-page-header__title">Review design documentation</h1>
        </div>
        <div className="admin-tpl-editor-bar__actions">
          {!isPublished && designData ? (
            <button
              type="button"
              className="button-primary"
              disabled={!dirty || saving}
              onClick={() => void saveReview()}
            >
              {saving ? "Saving…" : "Save review"}
            </button>
          ) : null}
        </div>
      </div>

      {notice ? <Notice tone={notice.tone}>{notice.title}</Notice> : null}
      {isPublished ? (
        <Notice tone="info" title="Published template">
          Unpublish this template in the editor before saving review overrides.
        </Notice>
      ) : null}

      {!designData ? (
        <Notice tone="info" title="No parsed design documentation yet">
          Upload a DESIGN.md file in the editor first to generate structured documentation.
        </Notice>
      ) : (
        <div className="admin-tpl-review-split">
          <section className="admin-tpl-review-pane" aria-label="Structured documentation">
            {tabs.length > 0 ? (
              <div className="admin-tpl-review-tabs" role="tablist" aria-label="Design categories">
                {tabs.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === tab.id}
                    className={
                      activeTab === tab.id
                        ? "admin-tpl-type-tab admin-tpl-type-tab--active"
                        : "admin-tpl-type-tab"
                    }
                    onClick={() => setActiveTab(tab.id)}
                  >
                    {tab.label} ({tab.count})
                  </button>
                ))}
              </div>
            ) : (
              <p className="admin-tpl-dialog-text">No structured entries were extracted.</p>
            )}

            <DesignReviewList
              activeTab={activeTab}
              designData={designData}
              conflicts={data.summary.conflicts}
              overrides={overrides}
              readOnly={isPublished}
              onEdit={setEditTarget}
            />
          </section>

          <section
            className="admin-tpl-review-pane admin-tpl-review-pane--source"
            aria-label="Original DESIGN.md"
          >
            {data.sourceMarkdown !== null ? (
              <TemplateSourceViewer markdown={data.sourceMarkdown} />
            ) : (
              <p className="tpl-source__unavailable">Original DESIGN.md source is unavailable.</p>
            )}
          </section>
        </div>
      )}

      <TemplateReviewEditDialog
        target={editTarget}
        onClose={() => setEditTarget(null)}
        onSave={(payload) => {
          setOverrides((prev) => applyReviewSave(prev, payload));
          setDirty(true);
          setEditTarget(null);
        }}
        onReset={(target) => {
          setOverrides((prev) => applyReviewReset(prev, target));
          setDirty(true);
          setEditTarget(null);
        }}
      />
    </AdminPage>
  );
}

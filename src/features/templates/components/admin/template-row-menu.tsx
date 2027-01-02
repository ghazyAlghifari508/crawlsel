import { useNavigate } from "@tanstack/react-router";
import {
  ArrowDownToLine,
  ArrowUpRight,
  ArrowUpToLine,
  Eye,
  MoreHorizontal,
  Pencil,
  Trash2,
} from "lucide-react";
import { Menu, type MenuSection } from "~/components/ui/knowns/menu";
import type { AdminTemplate } from "~/features/templates/types/admin";

export type TemplateLifecycleActionType = "publish" | "unpublish" | "delete";

export function TemplateRowMenu({
  template,
  onLifecycle,
}: {
  template: AdminTemplate;
  onLifecycle: (action: TemplateLifecycleActionType) => void;
}) {
  const navigate = useNavigate();
  const isPublished = template.status === "published";

  const sections: MenuSection[] = [
    {
      id: "navigation",
      items: [
        {
          id: "edit",
          label: "Edit",
          icon: <Pencil size={15} strokeWidth={1.75} aria-hidden="true" />,
          href: `/admin/templates/${encodeURIComponent(template.id)}/edit`,
        },
        {
          id: "preview",
          label: "Preview",
          icon: <Eye size={15} strokeWidth={1.75} aria-hidden="true" />,
          href: `/admin/templates/${encodeURIComponent(template.id)}/preview`,
        },
        ...(isPublished
          ? [
              {
                id: "view-published",
                label: "View published",
                icon: <ArrowUpRight size={15} strokeWidth={1.75} aria-hidden="true" />,
                href: `/templates/${encodeURIComponent(template.slug)}`,
                target: "_blank",
              },
            ]
          : []),
      ],
    },
    {
      id: "lifecycle",
      items: isPublished
        ? [
            {
              id: "unpublish",
              label: "Unpublish",
              icon: <ArrowDownToLine size={15} strokeWidth={1.75} aria-hidden="true" />,
            },
          ]
        : [
            {
              id: "publish",
              label: "Publish",
              icon: <ArrowUpToLine size={15} strokeWidth={1.75} aria-hidden="true" />,
            },
          ],
    },
    ...(!isPublished
      ? [
          {
            id: "danger",
            items: [
              {
                id: "delete",
                label: "Delete",
                icon: <Trash2 size={15} strokeWidth={1.75} aria-hidden="true" />,
                danger: true,
              },
            ],
          },
        ]
      : []),
  ];

  return (
    <Menu
      aria-label={`Actions for ${template.name}`}
      align="end"
      side="bottom"
      width={196}
      items={sections}
      trigger={
        <button
          type="button"
          className="admin-icon-btn"
          aria-label={`Actions for ${template.name}`}
        >
          <MoreHorizontal size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
      }
      onSelect={(item, event) => {
        if (item.id === "edit") {
          event.preventDefault();
          void navigate({
            to: "/admin/templates/$templateId/edit",
            params: { templateId: template.id },
          });
        } else if (item.id === "preview") {
          event.preventDefault();
          void navigate({
            to: "/admin/templates/$templateId/preview",
            params: { templateId: template.id },
          });
        } else if (item.id === "publish" || item.id === "unpublish" || item.id === "delete") {
          onLifecycle(item.id);
        }
      }}
    />
  );
}

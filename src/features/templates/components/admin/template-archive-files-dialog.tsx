import { FileArchive, FileCode2, Image as ImageIcon } from "lucide-react";
import { AdminDialog } from "~/features/admin/components/admin-page";
import type { HtmlArchiveSummary } from "~/features/templates/services/html-archive";
import { formatByteSize } from "./admin-template-utils";

export function TemplateArchiveFilesDialog({
  open,
  archiveInfo,
  onClose,
}: {
  open: boolean;
  archiveInfo: HtmlArchiveSummary | null;
  onClose: () => void;
}) {
  return (
    <AdminDialog
      open={open}
      wide
      title="Template files"
      description="Validated archive contents (read-only)."
      onClose={onClose}
      footer={
        <button type="button" className="button-secondary" onClick={onClose}>
          Close
        </button>
      }
    >
      {archiveInfo ? (
        <div className="admin-dialog-stack">
          <div className="admin-tpl-files-table-wrap">
            <table className="admin-tpl-files-table">
              <thead>
                <tr>
                  <th scope="col">File</th>
                  <th scope="col" className="admin-tpl-files-table__size">
                    Size
                  </th>
                </tr>
              </thead>
              <tbody>
                {archiveInfo.files.map((file) => (
                  <tr key={file.path}>
                    <td>
                      <span className="admin-tpl-files-table__path">
                        {file.kind === "html" ? (
                          <FileCode2 size={14} aria-hidden="true" />
                        ) : file.contentType.startsWith("image/") ? (
                          <ImageIcon size={14} aria-hidden="true" />
                        ) : (
                          <FileArchive size={14} aria-hidden="true" />
                        )}
                        <span>
                          {file.path}
                          {file.path === archiveInfo.activeEntry ? " (entry)" : ""}
                        </span>
                      </span>
                    </td>
                    <td className="admin-tpl-files-table__size">
                      {formatByteSize(file.byteLength)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="admin-tpl-files-summary">
            {archiveInfo.totalFiles} {archiveInfo.totalFiles === 1 ? "file" : "files"} ·{" "}
            {formatByteSize(archiveInfo.totalUncompressedBytes)} uncompressed
          </p>
        </div>
      ) : null}
    </AdminDialog>
  );
}

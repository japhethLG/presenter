// Deleting a presentation: asked first, and when it has a file of its own
// (the Word or PowerPoint file it was made from, or that it is), whether to
// keep that file in Media, under Documents, or delete it with it.
import { FileText, Trash2, X } from "lucide-react";
import type { Presentation } from "@ewport/core";
import { ICON, IconButton } from "../../shared/ui/index.ts";

export function DeletePresentationDialog({
  presentation: p,
  notes,
  onDelete,
  onClose,
}: {
  presentation: Presentation;
  notes: string;
  onDelete(keepFile: boolean): void;
  onClose(): void;
}) {
  const file = p.source?.split("/").pop();
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className="modal delete-presentation"
        role="dialog"
        aria-label={`Delete the presentation "${p.title}"`}
        onKeyDown={(e) => e.key === "Escape" && onClose()}
      >
        <header>
          <h2>Delete the presentation “{p.title}”?</h2>
          <span className="spacer" />
          <IconButton icon={X} label="Close" onClick={onClose} />
        </header>
        <div className="delete-body">
          {notes && <p className="muted">{notes}</p>}
          {file && (
            <p className="delete-file">
              <FileText {...ICON} aria-hidden />{" "}
              <span>
                It has a file, <strong>{file}</strong>. Keep it in Media, under Documents, to
                download or import again, or delete it too?
              </span>
            </p>
          )}
        </div>
        <footer>
          <span className="spacer" />
          <button type="button" onClick={onClose} autoFocus>
            Cancel
          </button>
          {file ? (
            <>
              <button type="button" className="danger" onClick={() => onDelete(false)}>
                <Trash2 {...ICON} aria-hidden /> Delete both
              </button>
              <button type="button" className="primary" onClick={() => onDelete(true)}>
                Delete, keep the file
              </button>
            </>
          ) : (
            <button type="button" className="danger" onClick={() => onDelete(false)}>
              <Trash2 {...ICON} aria-hidden /> Delete
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}

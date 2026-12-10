// Deleting a presentation: asked first, and when it has a file of its own
// (the Word or PowerPoint file it was made from, or that it is), whether to
// keep that file in Media, under Documents, or delete it with it.
import { FileText, Trash2, X } from "lucide-react";
import type { Presentation } from "@presenter/core";
import {
  Button,
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  ICON,
  IconButton,
  Spacer,
  TEXT,
} from "../../shared/ui/index.ts";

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
    <Dialog
      backdrop={{ onMouseDown: (e) => e.target === e.currentTarget && onClose() }}
      className="w-[min(520px,94vw)]"
      aria-label={`Delete the presentation "${p.title}"`}
      onKeyDown={(e) => e.key === "Escape" && onClose()}
    >
      <DialogHeader>
        <DialogTitle>Delete the presentation “{p.title}”?</DialogTitle>
        <Spacer />
        <IconButton icon={X} label="Close" onClick={onClose} />
      </DialogHeader>
      <div className="py-3.5 px-4 flex flex-col gap-2.5 text-md">
        {notes && <p className={TEXT.muted}>{notes}</p>}
        {file && (
          <p className="flex gap-2 items-start">
            <FileText {...ICON} className="flex-none mt-0.5 text-fg-muted" aria-hidden />{" "}
            <span>
              It has a file, <strong>{file}</strong>. Keep it in Media, under Documents, to download
              or import again, or delete it too?
            </span>
          </p>
        )}
      </div>
      <DialogFooter>
        <Spacer />
        <Button type="button" onClick={onClose} autoFocus>
          Cancel
        </Button>
        {file ? (
          <>
            <Button type="button" variant="danger" onClick={() => onDelete(false)}>
              <Trash2 {...ICON} aria-hidden /> Delete both
            </Button>
            <Button type="button" variant="primary" onClick={() => onDelete(true)}>
              Delete, keep the file
            </Button>
          </>
        ) : (
          <Button type="button" variant="danger" onClick={() => onDelete(false)}>
            <Trash2 {...ICON} aria-hidden /> Delete
          </Button>
        )}
      </DialogFooter>
    </Dialog>
  );
}

import { X } from "lucide-react";
import {
  Dialog,
  DialogHeader,
  DialogTitle,
  IconButton,
  Kbd,
  Spacer,
  TEXT,
  cn,
} from "../../shared/ui/index.ts";

const SHORTCUTS: [string, string[]][] = [
  ["Next slide", ["→", "↓", "Space", "Page Down"]],
  ["Previous slide", ["←", "↑", "Page Up"]],
  ["Put the preview live", ["Enter"]],
  ["Back to the tab on the output before", ["Backspace"]],
  ["Live's tabs (Words, Presentations, Media)", ["1", "2", "3"]],
  ["Black", ["B"]],
  ["Clear the text", ["C"]],
  ["Logo", ["L"]],
  ["Show these shortcuts", ["?"]],
];

export function Shortcuts({ onClose }: { onClose(): void }) {
  return (
    <Dialog
      backdrop={{ onMouseDown: (e) => e.target === e.currentTarget && onClose() }}
      className="w-[420px]"
      aria-label="Keyboard shortcuts"
      onKeyDown={(e) => e.key === "Escape" && onClose()}
    >
      <DialogHeader>
        <DialogTitle>Keyboard shortcuts</DialogTitle>
        <Spacer />
        <IconButton icon={X} label="Close" autoFocus onClick={onClose} />
      </DialogHeader>
      <dl className="m-0 py-2 px-4">
        {SHORTCUTS.map(([what, keys]) => (
          <div
            key={what}
            className="flex items-center justify-between h-[34px] border-b border-b-line last:[border-bottom:0]"
          >
            <dt>{what}</dt>
            <dd className="m-0 flex gap-1">
              {keys.map((k) => (
                <Kbd key={k}>{k}</Kbd>
              ))}
            </dd>
          </div>
        ))}
      </dl>
      <p className={cn(TEXT.muted, "px-4 pb-4")}>
        The shortcuts work anywhere except while typing in a text field.
      </p>
    </Dialog>
  );
}

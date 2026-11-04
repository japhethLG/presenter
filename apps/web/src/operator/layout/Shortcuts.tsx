import { X } from "lucide-react";
import { IconButton, Kbd } from "../../shared/ui/index.ts";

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
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className="modal shortcuts"
        role="dialog"
        aria-label="Keyboard shortcuts"
        onKeyDown={(e) => e.key === "Escape" && onClose()}
      >
        <header>
          <h2>Keyboard shortcuts</h2>
          <span className="spacer" />
          <IconButton icon={X} label="Close" autoFocus onClick={onClose} />
        </header>
        <dl>
          {SHORTCUTS.map(([what, keys]) => (
            <div key={what}>
              <dt>{what}</dt>
              <dd>
                {keys.map((k) => (
                  <Kbd key={k}>{k}</Kbd>
                ))}
              </dd>
            </div>
          ))}
        </dl>
        <p className="muted">The shortcuts work anywhere except while typing in a text field.</p>
      </div>
    </div>
  );
}

import { useState } from "react";
import { Copy, FileDown, FileUp, MoreHorizontal, Trash2 } from "lucide-react";
import {
  BG_CLEAR,
  Button,
  cn,
  ICON,
  Input,
  Menu,
  PopoverBody,
  TEXT,
} from "../../shared/ui/index.ts";
import { useOperatorContext } from "../state/OperatorContext.tsx";

const when = (at: number) => {
  const d = new Date(at);
  return d.toDateString() === new Date().toDateString()
    ? `today ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
    : d.toLocaleDateString([], {
        month: "short",
        day: "numeric",
        year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
      });
};

/**
 * The button that opens a saved schedule: its title over its size and date. Under the pointer it
 * shows nothing of its own (the row does), pressed meanwhile too (its hover rule outranked `:active`).
 */
const OPEN = cn(
  "flex-1 min-w-0 h-auto py-1.5 px-2 justify-start flex-col items-start gap-0 text-left",
  BG_CLEAR,
  "border-0 border-none border-current",
  "enabled:hover:bg-transparent enabled:hover:bg-position-[0_0]",
  "enabled:hover:active:bg-transparent enabled:hover:active:bg-position-[0_0]",
);

/** Every saved schedule, newest first: open one, copy it or delete it. Changes are saved as they are made. */
export function SchedulePicker({ onImportFile, onDone }: { onImportFile(): void; onDone(): void }) {
  const op = useOperatorContext();
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const list = [...op.schedules]
    .sort((a, b) => b.updated - a.updated)
    .filter((s) => !q || s.title.toLowerCase().includes(q));
  return (
    <PopoverBody
      className={cn(
        "[&_section]:p-2 [&_section]:gap-1.5",
        // the foot's buttons in a row, at the end
        "[&_section:last-child]:flex-row [&_section:last-child]:justify-end",
      )}
    >
      <section>
        <Input
          type="search"
          className="w-full"
          aria-label="Find a schedule"
          placeholder="Find a schedule"
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <ul
          className="m-0 p-0 list-none max-h-[min(360px,60vh)] overflow-auto"
          data-testid="saved-schedules"
        >
          {list.map((s) => (
            <li
              key={s.id}
              className={cn(
                "group/saved flex items-center gap-1 rounded-sm",
                "hover:bg-surface-3 focus-within:bg-surface-3",
                "aria-[current=true]:[box-shadow:inset_2px_0_0_var(--accent)]",
              )}
              data-testid="saved-schedule"
              aria-current={s.id === op.schedule.id}
            >
              <Button
                type="button"
                className={OPEN}
                onClick={() => {
                  op.openScheduleById(s.id);
                  onDone();
                }}
              >
                <span
                  className="max-w-full overflow-hidden text-ellipsis font-medium"
                  data-slot="saved-title"
                >
                  {s.title || "Untitled schedule"}
                </span>
                <span className="text-fg-subtle text-xs">
                  {s.items.length} {s.items.length === 1 ? "item" : "items"} · {when(s.updated)}
                </span>
              </Button>
              <Menu
                label={`Actions for ${s.title}`}
                align="end"
                // shown under the pointer, with focus in the row, or open
                triggerClassName={cn(
                  "w-6 h-6 mr-1 opacity-0",
                  "group-hover/saved:opacity-100 group-focus-within/saved:opacity-100",
                  "aria-expanded:opacity-100",
                )}
                trigger={<MoreHorizontal {...ICON} aria-hidden />}
                entries={[
                  {
                    label: "Duplicate",
                    icon: Copy,
                    onSelect: () => {
                      op.duplicateSchedule(s.id);
                      onDone();
                    },
                  },
                  {
                    label: "Delete",
                    icon: Trash2,
                    danger: true,
                    onSelect: () =>
                      confirm(`Delete the schedule "${s.title}"?`) && op.deleteSchedule(s.id),
                  },
                ]}
              />
            </li>
          ))}
          {list.length === 0 && (
            <li className={cn(TEXT.muted, "p-2")}>
              {q ? "No schedule by that name." : "No saved schedules yet."}
            </li>
          )}
        </ul>
      </section>
      <section>
        <Button type="button" onClick={onImportFile}>
          <FileUp {...ICON} aria-hidden /> Import file…
        </Button>
        <Button
          type="button"
          disabled={op.schedule.items.length === 0}
          onClick={() => {
            op.downloadSchedule();
            onDone();
          }}
        >
          <FileDown {...ICON} aria-hidden /> Export this one…
        </Button>
      </section>
    </PopoverBody>
  );
}

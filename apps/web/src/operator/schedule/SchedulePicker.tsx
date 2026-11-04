import { useState } from "react";
import { Copy, FileDown, FileUp, MoreHorizontal, Trash2 } from "lucide-react";
import { ICON, Menu } from "../../shared/ui/index.ts";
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

/** Every saved schedule, newest first: open one, copy it or delete it. Changes are saved as they are made. */
export function SchedulePicker({ onImportFile, onDone }: { onImportFile(): void; onDone(): void }) {
  const op = useOperatorContext();
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const list = [...op.schedules]
    .sort((a, b) => b.updated - a.updated)
    .filter((s) => !q || s.title.toLowerCase().includes(q));
  return (
    <div className="popover-body">
      <section>
        <input
          type="search"
          aria-label="Find a schedule"
          placeholder="Find a schedule"
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <ul className="saved-schedules" data-testid="saved-schedules">
          {list.map((s) => (
            <li
              key={s.id}
              className="saved-schedule"
              data-testid="saved-schedule"
              aria-current={s.id === op.schedule.id}
            >
              <button
                type="button"
                onClick={() => {
                  op.openScheduleById(s.id);
                  onDone();
                }}
              >
                <span className="saved-title">{s.title || "Untitled schedule"}</span>
                <span className="saved-meta">
                  {s.items.length} {s.items.length === 1 ? "item" : "items"} · {when(s.updated)}
                </span>
              </button>
              <Menu
                label={`Actions for ${s.title}`}
                className="icon-menu"
                align="end"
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
            <li className="muted saved-none">
              {q ? "No schedule by that name." : "No saved schedules yet."}
            </li>
          )}
        </ul>
      </section>
      <section className="picker-foot">
        <button type="button" onClick={onImportFile}>
          <FileUp {...ICON} aria-hidden /> Import file…
        </button>
        <button
          type="button"
          disabled={op.schedule.items.length === 0}
          onClick={() => {
            op.downloadSchedule();
            onDone();
          }}
        >
          <FileDown {...ICON} aria-hidden /> Export this one…
        </button>
      </section>
    </div>
  );
}

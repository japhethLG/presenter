import { useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  CircleHelp,
  MonitorPlay,
  StickyNote,
  FilePlus,
  Film,
  FolderOpen,
  ImageIcon,
  ListMusic,
  Music,
  Presentation,
  TriangleAlert,
  X,
} from "lucide-react";
import { isKnownItem, type ScheduleItem } from "@ewport/core";
import { HistorySection } from "../history/History.tsx";
import { accepts, startDrag } from "../state/drag.ts";
import { Empty, IconButton, Popover } from "../../shared/ui/index.ts";
import type { Operator } from "../state/useOperator.ts";
import type { Layout } from "../layout/panelSizes.ts";
import { SchedulePicker } from "./SchedulePicker.tsx";
import { Splitter } from "../layout/Splitter.tsx";

/** A schedule item's note, typed in place: Enter or leaving keeps it, Escape drops the change. */
function NoteInput({ initial, onDone }: { initial: string; onDone(note: string | null): void }) {
  const [value, setValue] = useState(initial);
  return (
    <input
      className="item-note-input"
      aria-label="Note"
      placeholder="A note for whoever runs the service"
      autoFocus
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onBlur={() => onDone(value)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") onDone(null);
      }}
    />
  );
}

const TYPE_ICON = {
  song: Music,
  scripture: BookOpen,
  presentation: Presentation,
  embed: MonitorPlay,
} as const;
const typeIcon = (item: ScheduleItem) =>
  item.type === "media"
    ? /\.(mp4|mov|webm|m4v)$/i.test(item.path)
      ? Film
      : ImageIcon
    : (TYPE_ICON[item.type as keyof typeof TYPE_ICON] ?? CircleHelp);

export function SchedulePanel({
  op,
  onImportFile,
  pickerOpen,
  setPickerOpen,
  layout,
  saveLayout,
}: {
  op: Operator;
  onImportFile(): void;
  pickerOpen: boolean;
  setPickerOpen(open: boolean): void;
  layout: Layout;
  saveLayout(next: Layout): void;
}) {
  const { schedule, preview, live } = op;
  const panel = useRef<HTMLElement>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [noting, setNoting] = useState<string | null>(null);
  const pickerButton = useRef<HTMLButtonElement>(null);
  const drop = (e: React.DragEvent, beforeId?: string) => {
    setDropTarget(null);
    op.dropOnSchedule(e, beforeId);
  };
  return (
    <section className="panel schedule" ref={panel}>
      <header className="panel-head">
        <input
          className="schedule-title"
          aria-label="Schedule title"
          value={schedule.title}
          onChange={(e) => op.saveSchedule({ ...schedule, title: e.target.value })}
        />
        <IconButton icon={FilePlus} label="New schedule" onClick={op.newSchedule} />
        <IconButton
          ref={pickerButton}
          icon={FolderOpen}
          label="Saved schedules"
          aria-expanded={pickerOpen}
          onClick={() => setPickerOpen(!pickerOpen)}
        />
      </header>
      <Popover
        label="Saved schedules"
        className="schedule-picker"
        align="start"
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        anchor={pickerButton}
      >
        <SchedulePicker
          op={op}
          onImportFile={() => {
            setPickerOpen(false);
            onImportFile();
          }}
          onDone={() => setPickerOpen(false)}
        />
      </Popover>
      <ol
        className={`schedule-list ${dropTarget === "end" ? "drop-end" : ""}`}
        data-testid="schedule-list"
        aria-label="Schedule"
        onDragOver={(e) => {
          if (accepts(e)) {
            e.preventDefault();
            setDropTarget("end");
          }
        }}
        onDragLeave={(e) => e.currentTarget === e.target && setDropTarget(null)}
        onDrop={(e) => drop(e)}
      >
        {schedule.items.map((item) => {
          const newer = !isKnownItem(item);
          const missing = !newer && op.slidesOf(item).length === 0;
          const isLive = live?.item.id === item.id;
          const Icon = missing ? TriangleAlert : typeIcon(item);
          return (
            <li
              key={item.id}
              draggable={noting !== item.id}
              data-testid="schedule-item"
              data-live={isLive || undefined}
              data-missing={missing || undefined}
              data-newer={newer || undefined}
              data-drop={dropTarget === item.id || undefined}
              aria-selected={preview?.item.id === item.id}
              className="schedule-item"
              title={
                newer
                  ? "Made with a newer version of Presenter: update this one to show it."
                  : missing
                    ? "Missing: its song, Bible or file is not in this library. Import it, or remove this item."
                    : undefined
              }
              onDragStart={(e) => startDrag(e, { kind: "schedule", id: item.id })}
              onDragOver={(e) => {
                if (!accepts(e)) return;
                e.preventDefault();
                e.stopPropagation();
                setDropTarget(item.id);
              }}
              onDrop={(e) => drop(e, item.id)}
              onClick={() => op.setPreview({ item, index: 0 })}
              onDoubleClick={() =>
                op.planner ? op.setPreview({ item, index: 0 }) : op.goLive(item, 0)
              }
            >
              <Icon className="item-icon" size={15} strokeWidth={1.75} aria-hidden />
              <span className="item-text">
                <span className="item-title" data-testid="item-title">
                  {item.title}
                </span>
                {noting === item.id ? (
                  <NoteInput
                    initial={item.note ?? ""}
                    onDone={(note) => {
                      setNoting(null);
                      if (note !== null) op.setNote(item.id, note);
                    }}
                  />
                ) : (
                  item.note && (
                    <span className="item-note" data-testid="item-note">
                      {item.note}
                    </span>
                  )
                )}
              </span>
              {isLive && <span className="live-tag">Live</span>}
              <span className="item-actions">
                <IconButton
                  icon={StickyNote}
                  label={item.note ? "Edit the note" : "Add a note"}
                  onClick={(e) => {
                    e.stopPropagation();
                    setNoting(item.id);
                  }}
                />
                <IconButton
                  icon={ArrowUp}
                  label="Move up"
                  onClick={(e) => {
                    e.stopPropagation();
                    op.moveItem(item.id, -1);
                  }}
                />
                <IconButton
                  icon={ArrowDown}
                  label="Move down"
                  onClick={(e) => {
                    e.stopPropagation();
                    op.moveItem(item.id, 1);
                  }}
                />
                <IconButton
                  icon={X}
                  label="Remove"
                  onClick={(e) => {
                    e.stopPropagation();
                    op.removeItem(item.id);
                  }}
                />
              </span>
            </li>
          );
        })}
      </ol>
      {schedule.items.length === 0 && (
        <Empty icon={ListMusic} title="The schedule is empty">
          Double-click a song, passage or picture in the library, or drag it here.
        </Empty>
      )}
      {schedule.items.length > 0 && (
        <footer className="panel-foot">
          {schedule.items.length} {schedule.items.length === 1 ? "item" : "items"}
        </footer>
      )}
      {layout.history && !op.planner && (
        <Splitter
          axis="y"
          label="Resize the history"
          onMove={(e) => {
            const r = panel.current!.getBoundingClientRect();
            // between 120 px for each, as a share of the panel (so it holds when the window is resized)
            const height = Math.min(r.height - 120, Math.max(120, r.bottom - e.clientY));
            saveLayout({ ...layout, historyShare: Math.round((height / r.height) * 1000) / 1000 });
          }}
        />
      )}
      {/* what went live: the operator's, and the planner has no Live */}
      {!op.planner && (
        <div
          className="history-holder"
          style={layout.history ? { height: `${layout.historyShare * 100}%` } : undefined}
        >
          <HistorySection
            op={op}
            open={layout.history}
            onToggle={() => saveLayout({ ...layout, history: !layout.history })}
          />
        </div>
      )}
    </section>
  );
}

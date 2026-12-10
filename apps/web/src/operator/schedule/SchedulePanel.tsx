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
import { isKnownItem, type ScheduleItem } from "@presenter/core";
import { HistorySection } from "../history/History.tsx";
import { accepts, startDrag } from "../state/drag.ts";
import {
  BG_CLEAR,
  cn,
  Empty,
  IconButton,
  Input,
  Panel,
  PanelFoot,
  PanelHead,
  Popover,
} from "../../shared/ui/index.ts";
import { useOperatorContext } from "../state/OperatorContext.tsx";
import type { Layout } from "../layout/panelSizes.ts";
import { SchedulePicker } from "./SchedulePicker.tsx";
import { Splitter } from "../layout/Splitter.tsx";

/** A schedule item's note, typed in place: Enter or leaving keeps it, Escape drops the change. */
function NoteInput({ initial, onDone }: { initial: string; onDone(note: string | null): void }) {
  const [value, setValue] = useState(initial);
  return (
    <Input
      className="h-5.5 mt-0.5 mx-0 mb-1 text-sm px-1.5 min-w-0"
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
/**
 * A row's actions (the note, move and remove buttons): on the row's right end, over its text, shown
 * under the pointer or with focus in the row; they take no room otherwise.
 */
const ACTIONS = cn(
  "absolute right-1 top-1 flex pl-3 opacity-0 pointer-events-none [transition:opacity_var(--ease)]",
  "bg-[linear-gradient(to_right,transparent,var(--surface-2)_12px)]",
  "group-aria-selected/item:bg-[linear-gradient(to_right,transparent,var(--selected-fade)_12px)]",
  "group-hover/item:opacity-100 group-hover/item:pointer-events-auto",
  "group-focus-within/item:opacity-100 group-focus-within/item:pointer-events-auto",
);
/** An item: the live one marked on its left edge, a drop line on its top while one is dragged over it. */
const ITEM = cn(
  "group/item relative flex items-center gap-2.5 h-8 py-0 pr-1.5 pl-3 cursor-default select-none",
  "[&[draggable]]:cursor-grab hover:bg-surface-2 aria-selected:bg-accent-soft",
  // with a note (or its field) it grows to fit
  "has-[[data-testid=item-note],input]:h-auto has-[[data-testid=item-note],input]:min-h-8",
  "has-[[data-testid=item-note],input]:py-1",
  "data-live:before:content-[''] data-live:before:absolute data-live:before:left-0",
  "data-live:before:top-1 data-live:before:bottom-1 data-live:before:w-0.75",
  "data-live:before:rounded-r-[2px] data-live:before:bg-live",
  "data-drop:after:content-[''] data-drop:after:absolute data-drop:after:left-2",
  "data-drop:after:right-2 data-drop:after:-top-px data-drop:after:h-0.5",
  "data-drop:after:bg-accent data-drop:after:rounded-[1px]",
);
const ELLIPSIS = "min-w-0 overflow-hidden text-ellipsis whitespace-nowrap";

const typeIcon = (item: ScheduleItem) =>
  item.type === "media"
    ? /\.(mp4|mov|webm|m4v)$/i.test(item.path)
      ? Film
      : ImageIcon
    : (TYPE_ICON[item.type as keyof typeof TYPE_ICON] ?? CircleHelp);

export function SchedulePanel({
  onImportFile,
  pickerOpen,
  setPickerOpen,
  layout,
  saveLayout,
}: {
  onImportFile(): void;
  pickerOpen: boolean;
  setPickerOpen(open: boolean): void;
  layout: Layout;
  saveLayout(next: Layout): void;
}) {
  const op = useOperatorContext();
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
    <Panel ref={panel}>
      <PanelHead>
        <Input
          className={cn(
            "flex-1 min-w-0 h-6.5 -ml-1.5 px-1.5 border-transparent font-semibold",
            BG_CLEAR,
            // its hover rule outranked the focus one
            "hover:border-line-strong hover:focus:border-line-strong",
          )}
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
      </PanelHead>
      <Popover
        label="Saved schedules"
        className="w-85"
        align="start"
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        anchor={pickerButton}
      >
        <SchedulePicker
          onImportFile={() => {
            setPickerOpen(false);
            onImportFile();
          }}
          onDone={() => setPickerOpen(false)}
        />
      </Popover>
      <ol
        className={cn(
          "list-none m-0 py-1 px-0 overflow-auto min-h-10 flex-1",
          // as high as its items when the empty state follows it
          "has-[+[data-slot=empty-state]]:flex-none",
          "data-drop:[box-shadow:inset_0_-2px_0_var(--accent)]",
        )}
        data-testid="schedule-list"
        data-drop={dropTarget === "end" || undefined}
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
              className={ITEM}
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
              <Icon
                className={cn(
                  "flex-none text-fg-subtle group-aria-selected/item:text-accent",
                  "group-data-missing/item:text-warn",
                )}
                size={15}
                strokeWidth={1.75}
                aria-hidden
              />
              <span className="flex-1 min-w-0 flex flex-col">
                <span
                  className={cn(ELLIPSIS, "group-data-missing/item:text-fg-subtle")}
                  data-testid="item-title"
                >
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
                    <span
                      className={cn(ELLIPSIS, "text-xs text-fg-subtle -mt-px")}
                      data-testid="item-note"
                    >
                      {item.note}
                    </span>
                  )
                )}
              </span>
              {isLive && (
                <span className="text-[10px] font-bold tracking-[0.06em] uppercase text-live">
                  Live
                </span>
              )}
              <span className={ACTIONS} data-slot="item-actions">
                <IconButton
                  icon={StickyNote}
                  label={item.note ? "Edit the note" : "Add a note"}
                  className="w-6 h-6"
                  onClick={(e) => {
                    e.stopPropagation();
                    setNoting(item.id);
                  }}
                />
                <IconButton
                  icon={ArrowUp}
                  label="Move up"
                  className="w-6 h-6"
                  onClick={(e) => {
                    e.stopPropagation();
                    op.moveItem(item.id, -1);
                  }}
                />
                <IconButton
                  icon={ArrowDown}
                  label="Move down"
                  className="w-6 h-6"
                  onClick={(e) => {
                    e.stopPropagation();
                    op.moveItem(item.id, 1);
                  }}
                />
                <IconButton
                  icon={X}
                  label="Remove"
                  className="w-6 h-6"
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
        <PanelFoot>
          {schedule.items.length} {schedule.items.length === 1 ? "item" : "items"}
        </PanelFoot>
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
          className="flex-none min-h-0 mt-auto flex flex-col"
          style={layout.history ? { height: `${layout.historyShare * 100}%` } : undefined}
        >
          <HistorySection
            open={layout.history}
            onToggle={() => saveLayout({ ...layout, history: !layout.history })}
          />
        </div>
      )}
    </Panel>
  );
}

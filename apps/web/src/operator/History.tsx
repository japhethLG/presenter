// What went live, at the bottom of the schedule panel (as VS Code's Outline
// and Timeline sit under its files): click to preview it again, double-click
// to take it live, drag it into the schedule. Each entry keeps the words it
// showed (core/history.ts), so a song deleted since still shows them; one
// changed since shows as it is now, and says so.
import { useMemo, useState } from "react";
import { BookOpen, ChevronDown, ChevronRight, Film, ImageIcon, MonitorPlay, Music, Plus, Presentation } from "lucide-react";
import { historyStatus, type HistoryEntry, type NewScheduleItem, type ScheduleItem } from "@ewport/core";
import { startDrag } from "./drag.ts";
import { ICON, IconButton } from "./ui.tsx";
import type { Operator } from "./useOperator.ts";

const ICONS: Record<string, typeof Music> = { song: Music, scripture: BookOpen, presentation: Presentation, embed: MonitorPlay };
const iconOf = (item: ScheduleItem) => (item.type === "media" ? (/\.(mp4|mov|webm|m4v)$/i.test(item.path) ? Film : ImageIcon) : (ICONS[item.type] ?? Music));
const time = (t: number) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, "");
/** "Today", "Yesterday", else the date. */
function dayOf(t: number) {
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const ago = Math.round((day(new Date()) - day(new Date(t))) / 86_400_000);
  return ago === 0 ? "Today" : ago === 1 ? "Yesterday" : new Date(t).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", year: ago > 300 ? "numeric" : undefined });
}
/** The newest this many are listed; a search looks through all. */
const SHOWN = 300;

export function HistorySection({ op, open, onToggle }: { op: Operator; open: boolean; onToggle(): void }) {
  const [query, setQuery] = useState("");
  const days = useMemo(() => {
    const q = plain(query.trim());
    const list = q ? op.history.filter((e) => plain(e.item.title).includes(q) || e.slides.some((s) => s.lines.some((l) => plain(l).includes(q)))) : op.history.slice(0, SHOWN);
    const out: { day: string; entries: HistoryEntry[] }[] = [];
    for (const e of list) {
      const d = dayOf(e.at);
      if (out.at(-1)?.day !== d) out.push({ day: d, entries: [] });
      out.at(-1)!.entries.push(e);
    }
    return out;
  }, [op.history, query]);

  return (
    <section className="side-section history-section" aria-label="History" data-open={open || undefined}>
      <button type="button" className="side-section-head" aria-expanded={open} onClick={onToggle}>
        {open ? <ChevronDown {...ICON} aria-hidden /> : <ChevronRight {...ICON} aria-hidden />}
        <span className="eyebrow">History</span>
        {op.history.length > 0 && <span className="filter-count">{op.history.length}</span>}
      </button>
      {open && (
        <div className="side-section-body">
          {op.history.length > 0 && (
            <input className="history-search" type="search" aria-label="Search the history" placeholder="Search what was shown" value={query} onChange={(e) => setQuery(e.target.value)} />
          )}
          <div className="history-list">
            {!op.history.length && <p className="history-empty">What goes live is listed here, to show again.</p>}
            {op.history.length > 0 && !days.length && <p className="history-empty">Nothing shown matches.</p>}
            {days.map((d) => (
              <div key={d.day} role="group" aria-label={d.day}>
                <div className="history-day">{d.day}</div>
                <ul>
                  {d.entries.map((e) => {
                    const now = op.currentSlides(e.item);
                    const status = historyStatus(e, now.length ? now : null);
                    const Icon = iconOf(e.item);
                    const { id: _, ...item } = e.item;
                    const isPreview = op.preview?.item.id === `history:${e.id}`;
                    return (
                      <li
                        key={e.id}
                        className="history-row"
                        data-testid="history-entry"
                        data-status={status}
                        aria-selected={isPreview}
                        draggable={status !== "deleted"}
                        title={status === "deleted" ? "Deleted since: shows the words it showed then" : status === "changed" ? "Changed since: shows as it is now" : undefined}
                        onDragStart={(ev) => startDrag(ev, { kind: "new", item: item as NewScheduleItem })}
                        onClick={() => op.setPreview({ item: op.historyItem(e), index: 0 })}
                        onDoubleClick={() => op.goLive(op.historyItem(e), 0)}
                      >
                        <span className="history-time">{time(e.at)}</span>
                        <Icon className="item-icon" size={14} strokeWidth={1.75} aria-hidden />
                        <span className="history-title" data-testid="history-title">{e.item.title}</span>
                        {status !== "same" && <span className={`history-mark ${status}`} aria-label={status === "changed" ? "Changed since" : "Deleted since"} />}
                        <span className="item-actions">
                          <IconButton
                            icon={Plus}
                            label="Add to schedule"
                            disabled={status === "deleted"}
                            onClick={(ev) => (ev.stopPropagation(), op.addToSchedule(item as NewScheduleItem))}
                          />
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

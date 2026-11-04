// What went live, at the bottom of the schedule panel (as VS Code's Outline
// and Timeline sit under its files): click to preview it again, double-click
// to take it live, drag it into the schedule. Each entry keeps the words it
// showed (core/history.ts), so a song deleted since still shows them; one
// changed since shows as it is now, and says so. Listed as one list, or under
// Live's tabs (Words, Presentations, Media), each with its own days, each
// folded away with a click (kept so on this computer).
import { useMemo, useState } from "react";
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  Film,
  ImageIcon,
  MonitorPlay,
  Music,
  Plus,
  Presentation,
  Trash2,
  X,
} from "lucide-react";
import {
  historyStatus,
  lastShown,
  LIVE_TAB_TITLES,
  liveTabOf,
  liveTabs,
  shownLabels,
  type HistoryEntry,
  type LiveTab,
  type NewScheduleItem,
  type ScheduleItem,
} from "@ewport/core";
import { device, saveDevice } from "../../shared/data/store.ts";
import { startDrag } from "../state/drag.ts";
import { ICON, IconButton } from "../../shared/ui/index.ts";
import { shownVerse } from "../state/shownVerse.ts";
import { useOperatorContext } from "../state/OperatorContext.tsx";

const ICONS: Record<string, typeof Music> = {
  song: Music,
  scripture: BookOpen,
  presentation: Presentation,
  embed: MonitorPlay,
};
const iconOf = (item: ScheduleItem) =>
  item.type === "media"
    ? /\.(mp4|mov|webm|m4v)$/i.test(item.path)
      ? Film
      : ImageIcon
    : (ICONS[item.type] ?? Music);
const time = (t: number) =>
  new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, "");
/** "Today", "Yesterday", else the date. */
function dayOf(t: number) {
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const ago = Math.round((day(new Date()) - day(new Date(t))) / 86_400_000);
  return ago === 0
    ? "Today"
    : ago === 1
      ? "Yesterday"
      : new Date(t).toLocaleDateString([], {
          weekday: "short",
          month: "short",
          day: "numeric",
          year: ago > 300 ? "numeric" : undefined,
        });
}
/** The newest this many are listed; a search or a date looks through all. */
const SHOWN = 300;

type When = "all" | "today" | "yesterday" | "7d" | "30d" | "date";
const WHEN: [When, string][] = [
  ["all", "All dates"],
  ["today", "Today"],
  ["yesterday", "Yesterday"],
  ["7d", "Last 7 days"],
  ["30d", "Last 30 days"],
  ["date", "A date…"],
];
/** The span of time a date filter means, as [from, to) in ms since 1970. */
function span(when: When, date: string): [number, number] | null {
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const today = midnight(new Date());
  const DAY = 86_400_000;
  if (when === "today") return [today, Infinity];
  if (when === "yesterday") return [today - DAY, today];
  if (when === "7d") return [today - 6 * DAY, Infinity];
  if (when === "30d") return [today - 29 * DAY, Infinity];
  if (when === "date" && date) {
    const [y, m, d] = date.split("-").map(Number);
    const from = new Date(y!, m! - 1, d!).getTime();
    return [from, from + DAY];
  }
  return null;
}

export function HistorySection({ open, onToggle }: { open: boolean; onToggle(): void }) {
  const op = useOperatorContext();
  const [query, setQuery] = useState("");
  const [when, setWhen] = useState<When>("all");
  const [date, setDate] = useState("");
  const [byTab, setByTab] = useState(() => Boolean(device().historyByTab));
  const group = (on: boolean) => {
    saveDevice({ ...device(), historyByTab: on || undefined });
    setByTab(on);
  };
  // the tabs folded away, by tab
  const [folded, setFolded] = useState<string[]>(() => device().historyFolded ?? []);
  const fold = (tab: string) => {
    const next = folded.includes(tab) ? folded.filter((t) => t !== tab) : [...folded, tab];
    saveDevice({ ...device(), historyFolded: next.length ? next : undefined });
    setFolded(next);
  };
  const groups = useMemo(() => {
    const q = plain(query.trim());
    const range = span(when, date);
    const matches = (e: HistoryEntry) =>
      (!range || (e.at >= range[0] && e.at < range[1])) &&
      (!q ||
        plain(e.item.title).includes(q) ||
        e.slides.some((s) => s.lines.some((l) => plain(l).includes(q))));
    const list = q || range ? op.history.filter(matches) : op.history.slice(0, SHOWN);
    const daysOf = (entries: HistoryEntry[]) => {
      const out: { day: string; entries: HistoryEntry[] }[] = [];
      for (const e of entries) {
        const d = dayOf(e.at);
        if (out.at(-1)?.day !== d) out.push({ day: d, entries: [] });
        out.at(-1)!.entries.push(e);
      }
      return out;
    };
    if (!byTab) return list.length ? [{ tab: null as LiveTab | null, days: daysOf(list) }] : [];
    // under Live's tabs, in their order (as Settings groups songs and verses now)
    return liveTabs(op.grouping)
      .map((tab) => ({
        tab: tab as LiveTab | null,
        days: daysOf(list.filter((e) => liveTabOf(e.item, op.grouping) === tab)),
      }))
      .filter((g) => g.days.length);
  }, [op.history, op.grouping, query, when, date, byTab]);

  return (
    <section
      className="side-section history-section"
      aria-label="History"
      data-open={open || undefined}
    >
      <div className="side-section-head">
        <button
          type="button"
          className="side-section-toggle"
          aria-expanded={open}
          onClick={onToggle}
        >
          {open ? <ChevronDown {...ICON} aria-hidden /> : <ChevronRight {...ICON} aria-hidden />}
          <span className="eyebrow">History</span>
          {op.history.length > 0 && <span className="filter-count">{op.history.length}</span>}
        </button>
        {open && op.history.length > 0 && (
          <IconButton
            icon={Trash2}
            label="Clear history"
            onClick={() =>
              confirm(
                `Clear all ${op.history.length} ${op.history.length === 1 ? "entry" : "entries"} of the history? Every computer on the account loses them.`,
              ) && void op.deleteHistory(op.history.map((e) => e.id))
            }
          />
        )}
      </div>
      {open && (
        <div className="side-section-body">
          {op.history.length > 0 && (
            <div className="history-filters">
              <input
                className="history-search"
                type="search"
                aria-label="Search the history"
                placeholder="Search what was shown"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <div className="history-dates">
                <select
                  aria-label="When"
                  value={when}
                  onChange={(e) => setWhen(e.target.value as When)}
                >
                  {WHEN.map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
                {when === "date" && (
                  <input
                    type="date"
                    aria-label="Date"
                    value={date}
                    max={new Date().toISOString().slice(0, 10)}
                    onChange={(e) => setDate(e.target.value)}
                  />
                )}
              </div>
              <div
                className="segmented history-grouping"
                role="radiogroup"
                aria-label="List the history"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={!byTab}
                  onClick={() => group(false)}
                >
                  One list
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={byTab}
                  title="Under Live's tabs: Words, Presentations, Media"
                  onClick={() => group(true)}
                >
                  By tab
                </button>
              </div>
            </div>
          )}
          <div className="history-list">
            {!op.history.length && (
              <p className="history-empty">What goes live is listed here, to show again.</p>
            )}
            {op.history.length > 0 && !groups.length && (
              <p className="history-empty">Nothing shown matches.</p>
            )}
            {groups.map(({ tab, days }) => (
              <div
                key={tab ?? "all"}
                role={tab ? "group" : undefined}
                aria-label={tab ? LIVE_TAB_TITLES[tab] : undefined}
              >
                {tab && (
                  <button
                    type="button"
                    className="history-tab"
                    aria-expanded={!folded.includes(tab)}
                    onClick={() => fold(tab)}
                  >
                    {folded.includes(tab) ? (
                      <ChevronRight {...ICON} aria-hidden />
                    ) : (
                      <ChevronDown {...ICON} aria-hidden />
                    )}
                    <span>{LIVE_TAB_TITLES[tab]}</span>
                    <span className="filter-count">
                      {days.reduce((n, d) => n + d.entries.length, 0)}
                    </span>
                  </button>
                )}
                {!(tab && folded.includes(tab)) &&
                  days.map((d) => (
                    <div key={d.day} role="group" aria-label={d.day}>
                      <div className="history-day">{d.day}</div>
                      <ul>
                        {d.entries.map((e) => {
                          const now = op.currentSlides(e.item);
                          const status = historyStatus(e, now.length ? now : null);
                          const Icon = iconOf(e.item);
                          const { id: _, ...item } = e.item;
                          const isPreview = op.preview?.item.id === `history:${e.id}`;
                          const labels = shownLabels(e);
                          return (
                            <li
                              key={e.id}
                              className="history-row"
                              data-testid="history-entry"
                              data-status={status}
                              aria-selected={isPreview}
                              draggable={status !== "deleted"}
                              title={
                                status === "deleted"
                                  ? "Deleted since: shows the words it showed then"
                                  : status === "changed"
                                    ? "Changed since: shows as it is now"
                                    : undefined
                              }
                              onDragStart={(ev) =>
                                startDrag(ev, { kind: "new", item: item as NewScheduleItem })
                              }
                              // again at the slide that was on screen when it left Live
                              onClick={() => {
                                op.setPreview({ item: op.historyItem(e), index: lastShown(e) });
                                shownVerse(e.item);
                              }}
                              onDoubleClick={() => {
                                op.goLive(op.historyItem(e), lastShown(e));
                                shownVerse(e.item);
                              }}
                            >
                              <span className="history-time">{time(e.at)}</span>
                              <Icon
                                className="item-icon"
                                size={14}
                                strokeWidth={1.75}
                                aria-hidden
                              />
                              <span className="history-text">
                                <span className="history-title" data-testid="history-title">
                                  {e.item.title}
                                </span>
                                {labels.length > 0 && (
                                  <span
                                    className="history-slides"
                                    data-testid="history-slides"
                                    title={labels.join(" · ")}
                                  >
                                    {labels.join(" · ")}
                                  </span>
                                )}
                              </span>
                              {status !== "same" && (
                                <span
                                  className={`history-mark ${status}`}
                                  aria-label={
                                    status === "changed" ? "Changed since" : "Deleted since"
                                  }
                                />
                              )}
                              <span className="item-actions">
                                <IconButton
                                  icon={Plus}
                                  label="Add to schedule"
                                  disabled={status === "deleted"}
                                  onClick={(ev) => {
                                    ev.stopPropagation();
                                    op.addToSchedule(item as NewScheduleItem);
                                  }}
                                />
                                <IconButton
                                  icon={X}
                                  label="Delete from the history"
                                  onClick={(ev) => {
                                    ev.stopPropagation();
                                    void op.deleteHistory([e.id]);
                                  }}
                                />
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

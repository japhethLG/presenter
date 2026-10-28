// What went live, day by day: with the words it showed then, whether its song,
// passage or file has changed or gone since, and the songs' usage for CCLI
// reporting. The entries are recorded in useOperator.ts (core/history.ts).
import { useEffect, useMemo, useState } from "react";
import { BookOpen, ChevronDown, ChevronRight, Download, Film, ImageIcon, MonitorPlay, Music, Plus, Presentation, X } from "lucide-react";
import { historyStatus, songUsage, usageCsv, type HistoryEntry, type NewScheduleItem, type ScheduleItem } from "@ewport/core";
import { getAll } from "../store.ts";
import { onRemoteChange } from "../sync.ts";
import { Empty, ICON, IconButton } from "./ui.tsx";
import type { Operator } from "./useOperator.ts";

const PERIODS = [
  { id: "4w", label: "Last 4 weeks", days: 28 },
  { id: "3m", label: "Last 3 months", days: 91 },
  { id: "12m", label: "Last 12 months", days: 365 },
  { id: "all", label: "All", days: Infinity },
] as const;

const ICONS: Record<string, typeof Music> = { song: Music, scripture: BookOpen, presentation: Presentation, embed: MonitorPlay };
const iconOf = (item: ScheduleItem) => (item.type === "media" ? (/\.(mp4|mov|webm|m4v)$/i.test(item.path) ? Film : ImageIcon) : (ICONS[item.type] ?? Music));
const day = (t: number) => new Date(t).toLocaleDateString([], { weekday: "long", year: "numeric", month: "long", day: "numeric" });
const time = (t: number) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, "");

export function History({ op, onClose }: { op: Operator; onClose(): void }) {
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null);
  const [period, setPeriod] = useState<(typeof PERIODS)[number]["id"]>("3m");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    const load = () => void getAll("history").then((all) => setEntries(all.sort((a, b) => b.at - a.at)));
    load();
    return onRemoteChange((stores) => stores.has("history") && load());
  }, []);

  const since = Date.now() - PERIODS.find((p) => p.id === period)!.days * 86_400_000;
  const shown = useMemo(() => {
    const q = plain(query.trim());
    return (entries ?? []).filter((e) => e.at >= since && (!q || plain(e.item.title).includes(q) || e.slides.some((s) => s.lines.some((l) => plain(l).includes(q)))));
  }, [entries, since, query]);
  const days = useMemo(() => {
    const out: { day: string; entries: HistoryEntry[] }[] = [];
    for (const e of shown) {
      const d = day(e.at);
      if (out.at(-1)?.day !== d) out.push({ day: d, entries: [] });
      out.at(-1)!.entries.push(e);
    }
    return out;
  }, [shown]);

  function downloadReport() {
    const rows = songUsage(entries ?? [], since, Date.now());
    if (!rows.length) return op.setStatus("No songs went live in this period.", "error");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([usageCsv(rows)], { type: "text/csv" }));
    a.download = `song-usage-${period === "all" ? "all" : new Date(since).toISOString().slice(0, 10)}-to-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    op.setStatus(`Saved the song report: ${rows.length} ${rows.length === 1 ? "song" : "songs"}`);
  }

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal history" role="dialog" aria-label="History" onKeyDown={(e) => e.key === "Escape" && onClose()}>
        <header>
          <h2>History</h2>
          <span className="spacer" />
          <IconButton icon={X} label="Close" autoFocus onClick={onClose} />
        </header>
        <div className="history-toolbar">
          <select aria-label="Period" value={period} onChange={(e) => setPeriod(e.target.value as typeof period)}>
            {PERIODS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
          <input className="search" type="search" aria-label="Search the history" placeholder="Search titles and words" value={query} onChange={(e) => setQuery(e.target.value)} />
          <button type="button" onClick={downloadReport} title="The songs shown in this period, with their CCLI numbers and how often: for CCLI reporting">
            <Download {...ICON} aria-hidden /> Song report (CSV)
          </button>
        </div>
        <div className="history-body">
          {entries && !shown.length ? (
            <Empty icon={Music} title={entries.length ? "Nothing here" : "Nothing has gone live yet"}>
              {entries.length ? "Nothing in this period matches." : "Everything that goes live is listed here, with the words it showed."}
            </Empty>
          ) : (
            days.map((d) => (
              <section key={d.day} className="history-day">
                <h3 className="eyebrow">{d.day}</h3>
                <ul>
                  {d.entries.map((e) => {
                    const now = op.slidesOf(e.item);
                    const status = historyStatus(e, now.length ? now : null);
                    const Icon = iconOf(e.item);
                    const expanded = open === e.id;
                    return (
                      <li key={e.id} className="history-entry" data-testid="history-entry" data-status={status}>
                        <div className="history-row">
                          <button type="button" className="history-toggle" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : e.id)}>
                            {expanded ? <ChevronDown {...ICON} aria-hidden /> : <ChevronRight {...ICON} aria-hidden />}
                            <span className="history-time">{time(e.at)}</span>
                            <Icon {...ICON} aria-hidden className="history-icon" />
                            <span className="history-title" data-testid="history-title">{e.item.title}</span>
                            <span className="muted history-where">{e.scheduleTitle}</span>
                          </button>
                          {status !== "same" && <span className={`history-badge ${status}`}>{status === "changed" ? "Changed since" : "Deleted"}</span>}
                          <span className="muted history-count">{e.shown.length} of {e.slides.length} {e.slides.length === 1 ? "slide" : "slides"}</span>
                          <IconButton
                            icon={Plus}
                            label="Add to schedule"
                            disabled={status === "deleted"}
                            title={status === "deleted" ? "Its song, Bible or file is no longer in the library" : "Add to schedule"}
                            onClick={() => {
                              const { id: _, ...item } = e.item;
                              op.addToSchedule(item as NewScheduleItem);
                              op.setStatus(`Added "${e.item.title}" to the schedule`);
                            }}
                          />
                        </div>
                        {expanded && (
                          <ol className="history-slides" aria-label={`What ${e.item.title} showed`}>
                            {e.slides.map((s, i) => (
                              <li key={i} data-shown={e.shown.includes(i) || undefined}>
                                <span className="history-slide-label">{s.label || `Slide ${i + 1}`}{e.shown.includes(i) ? "" : " · not shown"}</span>
                                <span className="history-slide-words">{s.lines.join("\n") || "(no words)"}</span>
                              </li>
                            ))}
                          </ol>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))
          )}
        </div>
        <footer>
          <span className="muted">
            {countOf(shown.length)} · The words are kept as they were shown, even if the song or passage changes later.
          </span>
        </footer>
      </div>
    </div>
  );
}

const countOf = (n: number) => `${n} ${n === 1 ? "item" : "items"}`;

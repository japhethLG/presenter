// The remote's page (docs/remote.md): what's on Live and Preview as they
// really look (drawn here, as the output draws them), the schedule and the
// library, and the operator's controls without the editing.
//
// Laid out for the screen it's on:
// - a phone: a bar on top, Live and its big Previous and Next, and a tab bar
//   at the bottom (Live, Schedule, Library, Preview); away from Live, a slim
//   Live bar stays on top, to step on while looking for the next thing;
// - a tablet, or a phone on its side: Live in one column, Preview, the
//   schedule and the library in tabs in the other;
// - a laptop: as the operator window: the schedule and the library, Preview,
//   and Live.
// A speaker view (the stage's) and the alerts sheet go over any of them.
import type { LiveTab, SlideContent, Theme } from "@ewport/core";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Eye,
  Film,
  Globe,
  ImageIcon,
  Layers,
  ListMusic,
  type LucideIcon,
  Megaphone,
  MonitorPlay,
  Music,
  Pause,
  Play,
  Presentation,
  RotateCcw,
  Search,
  Undo2,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { clock, followedAt } from "../MediaPlayback.ts";
import { SlideView } from "../SlideView.tsx";
import type { Connection, RemoteClient } from "./client.ts";
import { found } from "./Computers.tsx";
import type { RemoteItem, RemoteLibrary, RemoteSlides, RemoteState } from "@ewport/protocol";

const ICON = { size: 18, strokeWidth: 1.75, "aria-hidden": true } as const;

// ---- the slides, kept as they came

/**
 * The panels' slides as they came, by key: the state leaves them out once sent,
 * so they're kept here as each state arrives (before any panel shows them: one
 * shown later, the speaker view, Preview on a phone, finds them too).
 */
const slidesKept = new Map<string, { slides: SlideContent[]; theme: Theme | null }>();
function keepSlides(s: RemoteSlides | undefined) {
  if (!s?.slides) return;
  slidesKept.delete(s.key);
  slidesKept.set(s.key, { slides: s.slides, theme: s.theme ?? null });
  // the latest few: what Live and Preview showed lately
  while (slidesKept.size > 24) slidesKept.delete(slidesKept.keys().next().value!);
}
const NONE = { slides: [] as SlideContent[], theme: null as Theme | null };
const useSlides = (s: RemoteSlides | undefined) => (s && slidesKept.get(s.key)) || NONE;

// ---- small parts

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const o = new ResizeObserver(() => setW(el.clientWidth));
    o.observe(el);
    setW(el.clientWidth);
    return () => o.disconnect();
  }, []);
  return [ref, w] as const;
}

/** phone: under 640 px wide; tablet: under 1100; desktop: wider. */
type Layout = "phone" | "tablet" | "desktop";
function useLayout(): Layout {
  const of = (): Layout =>
    matchMedia("(min-width: 1100px)").matches
      ? "desktop"
      : matchMedia("(min-width: 640px)").matches
        ? "tablet"
        : "phone";
  const [layout, setLayout] = useState(of);
  useEffect(() => {
    const on = () => setLayout(of());
    addEventListener("resize", on);
    return () => removeEventListener("resize", on);
  }, []);
  return layout;
}

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

/** A slide as it looks; `empty` says what nothing means there. */
function Monitor({
  slide,
  theme,
  mode,
  logo,
  live,
  empty,
}: {
  slide: SlideContent | null;
  theme: Theme | null;
  mode?: RemoteState["mode"];
  logo?: string;
  live?: boolean;
  empty?: string;
}) {
  const [ref, w] = useWidth<HTMLDivElement>();
  return (
    <div className={`monitor${live ? " on-air" : ""}`} ref={ref}>
      {w > 0 && <SlideView slide={slide} theme={theme} mode={mode} logo={logo} width={w} />}
      {!slide && empty && <span className="monitor-empty">{empty}</span>}
    </div>
  );
}

/** A slide's picture, as wide as its place in the grid. */
function ThumbFrame({ slide, theme }: { slide: SlideContent; theme: Theme | null }) {
  const [ref, w] = useWidth<HTMLSpanElement>();
  return (
    <span className="thumb-frame" ref={ref}>
      {w > 0 && <SlideView slide={slide} theme={theme} width={w} still />}
    </span>
  );
}

/** A panel's slides, a picture each, in rows: the one shown marked; a tap picks one. */
function SlideGrid({
  slides,
  theme,
  index,
  onPick,
  label,
  live,
}: {
  slides: SlideContent[];
  theme: Theme | null;
  index: number;
  onPick(i: number): void;
  label: string;
  live?: boolean;
}) {
  const list = useRef<HTMLOListElement>(null);
  // the one shown kept in sight in its panel, where the panel scrolls (a laptop's column); never the page itself
  useEffect(() => {
    const el = list.current?.children[index] as HTMLElement | undefined;
    const box = el?.closest(".panel") as HTMLElement | null;
    if (
      !el ||
      !box ||
      box.scrollHeight <= box.clientHeight ||
      getComputedStyle(box).overflowY === "visible"
    )
      return;
    const a = el.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    if (a.top < b.top) box.scrollTop -= b.top - a.top + 8;
    else if (a.bottom > b.bottom) box.scrollTop += a.bottom - b.bottom + 8;
  }, [index, slides]);
  if (!slides.length) return null;
  return (
    <ol className={`slide-grid${live ? " live" : ""}`} ref={list} aria-label={label}>
      {slides.map((s, i) => (
        <li key={i}>
          <button
            type="button"
            className="thumb"
            aria-current={i === index}
            aria-label={`${s.label || `Slide ${i + 1}`}, ${i + 1} of ${slides.length}`}
            onClick={() => onPick(i)}
          >
            <ThumbFrame slide={s} theme={theme} />
            <span className="thumb-meta">
              <span className="thumb-label">{s.label || `Slide ${i + 1}`}</span>
              <span className="thumb-num">{i + 1}</span>
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}

type Run = (c: Parameters<RemoteClient["command"]>[0]) => void;

function MediaControls({ media, run }: { media: NonNullable<RemoteState["media"]>; run: Run }) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!media.playing || media.at === undefined) return;
    const t = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(t);
  }, [media.playing, media.when]);
  const known = media.at !== undefined && (media.duration ?? 0) > 0;
  const at = known
    ? followedAt({
        at: media.at!,
        duration: media.duration!,
        playing: media.playing,
        muted: media.muted,
        when: media.when!,
      })
    : 0;
  const off = !media.controllable;
  return (
    <div
      className="media"
      role="toolbar"
      aria-label="Video"
      title={off ? "This site's player can't be told what to do from here" : undefined}
    >
      <button
        type="button"
        className="icon"
        disabled={off}
        aria-label={media.playing ? "Pause" : "Play"}
        onClick={() => run({ cmd: "media", action: media.playing ? "pause" : "play" })}
      >
        {media.playing ? <Pause {...ICON} /> : <Play {...ICON} />}
      </button>
      <button
        type="button"
        className="icon"
        disabled={off}
        aria-label="Back to the start"
        onClick={() => run({ cmd: "media", action: "start" })}
      >
        <RotateCcw {...ICON} />
      </button>
      <span className="time">{known ? clock(at) : "–:––"}</span>
      <input
        type="range"
        aria-label="Where the video is"
        min={0}
        max={known ? media.duration : 1}
        step={0.5}
        value={known ? at : 0}
        disabled={off || !known}
        onChange={(e) => run({ cmd: "media", action: "seek", to: Number(e.target.value) })}
      />
      <span className="time">{known ? clock(media.duration!) : "–:––"}</span>
      <button
        type="button"
        className="icon"
        disabled={off}
        aria-label={media.muted ? "Turn the sound on" : "Mute"}
        onClick={() => run({ cmd: "media", action: media.muted ? "sound" : "mute" })}
      >
        {media.muted ? <VolumeX {...ICON} /> : <Volume2 {...ICON} />}
      </button>
    </div>
  );
}

// ---- Live

/** Live: what's on the output, as it looks, with the operator's controls (`slides`: its slides under it too). */
function LivePanel({
  s,
  run,
  slides: withSlides = true,
}: {
  s: RemoteState;
  run: Run;
  slides?: boolean;
}) {
  const { slides, theme } = useSlides(s.live?.slides);
  const index = s.live?.index ?? 0;
  const at = s.live ? { itemId: s.live.itemId, index } : undefined;
  const shownTabs = s.tabs.filter((t) => t.item);
  return (
    <section className="panel live" aria-label="Live">
      <header className="panel-head">
        <span className="badge live-badge">Live</span>
        <span className="title">{s.live?.title ?? "Nothing live"}</span>
        {s.live && slides.length > 0 && (
          <span className="count">{`${index + 1} / ${slides.length}`}</span>
        )}
      </header>
      {shownTabs.length > 1 && (
        <div className="segmented" role="tablist" aria-label="Live's tabs">
          {shownTabs.map((t) => (
            <button
              key={t.tab}
              type="button"
              role="tab"
              aria-selected={t.active}
              onClick={() => run({ cmd: "tab", tab: t.tab as LiveTab })}
              title={t.item}
            >
              {t.title}
            </button>
          ))}
        </div>
      )}
      <Monitor
        slide={slides[index] ?? null}
        theme={theme}
        mode={s.mode}
        logo={s.logo}
        live
        empty={s.live ? undefined : "Nothing on the output"}
      />
      <div className="step">
        <button
          type="button"
          className="prev"
          disabled={!s.live}
          aria-label="Previous slide"
          onClick={() => run({ cmd: "prev", at })}
        >
          <ChevronLeft {...ICON} size={22} />
          <span>Previous</span>
        </button>
        <button
          type="button"
          className="next"
          disabled={!s.live}
          aria-label="Next slide"
          onClick={() => run({ cmd: "next", at })}
        >
          <span>Next</span>
          <ChevronRight {...ICON} size={22} />
        </button>
      </div>
      <div className="modes" role="group" aria-label="The output">
        {(["black", "clear", "logo"] as const).map((m) => (
          <button key={m} type="button" aria-pressed={s.mode === m} onClick={() => run({ cmd: m })}>
            {m[0]!.toUpperCase() + m.slice(1)}
          </button>
        ))}
        <button
          type="button"
          className="back"
          disabled={!s.back}
          aria-label={s.back ? `Back to ${s.back}` : "Back"}
          title={s.back ? `Back to ${s.back}` : "Nothing to go back to"}
          onClick={() => run({ cmd: "back" })}
        >
          <Undo2 {...ICON} size={16} />
          <span>Back</span>
        </button>
      </div>
      {s.media && <MediaControls media={s.media} run={run} />}
      {withSlides && (
        <SlideGrid
          slides={slides}
          theme={theme}
          index={index}
          label="Live's slides"
          live
          onPick={(i) => s.live && run({ cmd: "live-slide", itemId: s.live.itemId, index: i })}
        />
      )}
    </section>
  );
}

/** Away from Live on a phone: what's live, and Previous and Next, kept in reach. */
function LiveBar({ s, run, onOpen }: { s: RemoteState; run: Run; onOpen(): void }) {
  const { slides } = useSlides(s.live?.slides);
  const index = s.live?.index ?? 0;
  const at = s.live ? { itemId: s.live.itemId, index } : undefined;
  return (
    <div className="live-bar" role="region" aria-label="Live, briefly">
      <button type="button" className="live-bar-text" onClick={onOpen}>
        <span className="badge live-badge">Live</span>
        <span className="title">{s.live?.title ?? "Nothing live"}</span>
        {s.live && slides.length > 0 && (
          <span className="count">{`${index + 1}/${slides.length}`}</span>
        )}
      </button>
      <button
        type="button"
        className="icon"
        disabled={!s.live}
        aria-label="Previous slide"
        onClick={() => run({ cmd: "prev", at })}
      >
        <ChevronLeft {...ICON} />
      </button>
      <button
        type="button"
        className="icon next"
        disabled={!s.live}
        aria-label="Next slide"
        onClick={() => run({ cmd: "next", at })}
      >
        <ChevronRight {...ICON} />
      </button>
    </div>
  );
}

// ---- Preview

function PreviewPanel({ s, run }: { s: RemoteState; run: Run }) {
  const { slides, theme } = useSlides(s.preview?.slides);
  const p = s.preview;
  return (
    <section className="panel preview" aria-label="Preview">
      <header className="panel-head">
        <span className="badge">Preview</span>
        <span className="title">{p?.title ?? "Nothing in Preview"}</span>
        {p && <span className="muted small">{p.inSchedule ? "Schedule" : "Library"}</span>}
      </header>
      <Monitor
        slide={p ? (slides[p.index] ?? null) : null}
        theme={theme}
        empty={p ? undefined : "Pick something in the schedule or the library"}
      />
      <button
        type="button"
        className="primary go-live"
        disabled={!p}
        onClick={() => p && run({ cmd: "go-live", itemId: p.itemId, index: p.index })}
      >
        <Play {...ICON} size={16} />
        Go live
      </button>
      <SlideGrid
        slides={slides}
        theme={theme}
        index={p?.index ?? 0}
        label="Preview's slides"
        onPick={(i) => p && run({ cmd: "preview-slide", itemId: p.itemId, index: i })}
      />
    </section>
  );
}

// ---- the schedule and the library

const TYPE_ICON: Record<string, LucideIcon> = {
  song: Music,
  scripture: BookOpen,
  presentation: Presentation,
  embed: MonitorPlay,
};
const typeIcon = (type: string, path?: string): LucideIcon =>
  type === "media"
    ? /\.(mp4|mov|webm|m4v)$/i.test(path ?? "")
      ? Film
      : ImageIcon
    : (TYPE_ICON[type] ?? Layers);

/** A row of the schedule or the library: a tap previews it; its play button takes it live. */
function ItemRow({
  icon: Icon,
  title,
  detail,
  live,
  previewing,
  onPreview,
  onLive,
}: {
  icon: LucideIcon;
  title: string;
  detail?: ReactNode;
  live?: boolean;
  previewing?: boolean;
  onPreview(): void;
  onLive(): void;
}) {
  return (
    <li className={`item${live ? " is-live" : ""}${previewing ? " is-preview" : ""}`}>
      <button
        type="button"
        className="item-main"
        aria-current={previewing || undefined}
        onClick={onPreview}
      >
        <Icon {...ICON} size={16} className="item-icon" />
        <span className="item-text">
          <span className="item-title">{title}</span>
          {detail && <span className="item-detail">{detail}</span>}
        </span>
        {live && <span className="badge live-badge">Live</span>}
      </button>
      <button
        type="button"
        className="icon item-live"
        aria-label={`Take ${title} live`}
        title="Take it live"
        onClick={onLive}
      >
        <Play {...ICON} size={16} />
      </button>
    </li>
  );
}

function SchedulePanel({
  s,
  run,
  takeLive,
}: {
  s: RemoteState;
  run: Run;
  takeLive(item: RemoteItem): void;
}) {
  return (
    <section className="panel schedule" aria-label="Schedule">
      <header className="panel-head">
        <span className="badge">Schedule</span>
        <span className="title">{s.schedule.title}</span>
        <span className="count">{s.schedule.items.length}</span>
      </header>
      {s.schedule.items.length ? (
        <ul className="list">
          {s.schedule.items.map((x) => (
            <ItemRow
              key={x.id}
              icon={typeIcon(x.type, x.title)}
              title={x.title}
              live={s.live?.itemId === x.id}
              previewing={s.preview?.itemId === x.id}
              onPreview={() => run({ cmd: "preview", item: { schedule: x.id } })}
              onLive={() => takeLive({ schedule: x.id })}
            />
          ))}
        </ul>
      ) : (
        <p className="empty">The schedule is empty.</p>
      )}
    </section>
  );
}

type LibraryTab = "songs" | "scripture" | "media" | "presentations";
const LIBRARY_TABS: [LibraryTab, string][] = [
  ["songs", "Songs"],
  ["scripture", "Scripture"],
  ["media", "Media"],
  ["presentations", "Presentations"],
];

function LibraryPanel({
  client,
  run,
  takeLive,
}: {
  client: RemoteClient;
  run: Run;
  takeLive(item: RemoteItem): void;
}) {
  const [lib, setLib] = useState<RemoteLibrary>();
  const [tab, setTab] = useState<LibraryTab>("songs");
  const [q, setQ] = useState("");
  const [lyrics, setLyrics] = useState<string[]>();
  const [bible, setBible] = useState<string>();
  const [ref, setRef] = useState("");
  const [verses, setVerses] = useState<{ found: { ref: string; text: string }[]; total: number }>();
  const [note, setNote] = useState<string>();
  useEffect(
    () =>
      void client
        .ask<RemoteLibrary>({ what: "library" })
        .then((l) => {
          setLib(l);
          setBible((b) => b ?? l.defaultBible ?? l.bibles[0]?.id);
        })
        .catch(() => undefined),
    [client],
  );
  // words of a song: asked of the operator page, a moment after typing stops
  useEffect(() => {
    if (q.trim().length < 3) return setLyrics(undefined);
    const t = setTimeout(
      () =>
        void client
          .ask<string[]>({ what: "song-search", q })
          .then(setLyrics)
          .catch(() => undefined),
      300,
    );
    return () => clearTimeout(t);
  }, [q, client]);
  const needle = q.trim().toLowerCase();
  const songs = useMemo(() => {
    if (!lib) return [];
    if (!needle) return lib.songs;
    const ids = new Set(lyrics ?? []);
    return lib.songs.filter((x) => x.title.toLowerCase().includes(needle) || ids.has(x.id));
  }, [lib, needle, lyrics]);
  const media = useMemo(
    () => (lib?.media ?? []).filter((p) => !needle || p.toLowerCase().includes(needle)),
    [lib, needle],
  );
  const presentations = useMemo(
    () =>
      (lib?.presentations ?? []).filter((p) => !needle || p.title.toLowerCase().includes(needle)),
    [lib, needle],
  );
  const findScripture = async (text: string) => {
    if (!bible || !text.trim()) return;
    setNote(undefined);
    const a = await client
      .ask<{ passage?: string; found?: { ref: string; text: string }[]; total?: number }>({
        what: "scripture",
        bible,
        text,
      })
      .catch((e: Error) => {
        setNote(e.message);
        return undefined;
      });
    if (!a) return;
    if (a.passage) {
      setVerses(undefined);
      run({ cmd: "preview", item: { scripture: { bible, passage: a.passage } } });
      setNote(`${a.passage}: in Preview.`);
    } else setVerses({ found: a.found ?? [], total: a.total ?? 0 });
  };
  const name = (path: string) => path.split("/").pop() ?? path;
  const LIMIT = 200;
  return (
    <section className="panel library" aria-label="Library">
      <div className="segmented" role="tablist" aria-label="Library">
        {LIBRARY_TABS.map(([t, label]) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
          >
            {label}
          </button>
        ))}
      </div>
      {!lib && <p className="empty">Loading the library…</p>}
      {lib && tab !== "scripture" && (
        <label className="search">
          <Search {...ICON} size={16} />
          <input
            type="search"
            placeholder={tab === "songs" ? "Search titles and lyrics" : `Search ${tab}`}
            aria-label={tab === "songs" ? "Search songs" : `Search ${tab}`}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
      )}
      {lib && tab === "songs" && (
        <ul className="list">
          {songs.slice(0, LIMIT).map((x) => (
            <ItemRow
              key={x.id}
              icon={Music}
              title={x.title}
              detail={x.author}
              onPreview={() => run({ cmd: "preview", item: { song: x.id } })}
              onLive={() => takeLive({ song: x.id })}
            />
          ))}
          {!songs.length && (
            <li className="empty">
              {needle ? "No song has that in its title or words." : "No songs in the library."}
            </li>
          )}
          {songs.length > LIMIT && (
            <li className="empty">{`${songs.length - LIMIT} more: search to narrow it.`}</li>
          )}
        </ul>
      )}
      {lib && tab === "scripture" && (
        <>
          <form
            className="scripture-form"
            onSubmit={(e) => {
              e.preventDefault();
              void findScripture(ref);
            }}
          >
            <select
              aria-label="Bible"
              value={bible ?? ""}
              onChange={(e) => setBible(e.target.value)}
            >
              {lib.bibles.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
            <label className="search">
              <Search {...ICON} size={16} />
              <input
                type="search"
                aria-label="Reference"
                placeholder="Jn 3:16, or words of a verse"
                value={ref}
                onChange={(e) => setRef(e.target.value)}
              />
            </label>
            <button type="submit" className="primary">
              Find
            </button>
          </form>
          {note && <p className="note">{note}</p>}
          {verses && (
            <ul className="list">
              {verses.found.map((v) => (
                <ItemRow
                  key={v.ref}
                  icon={BookOpen}
                  title={v.ref}
                  detail={v.text}
                  onPreview={() =>
                    bible && run({ cmd: "preview", item: { scripture: { bible, passage: v.ref } } })
                  }
                  onLive={() => bible && takeLive({ scripture: { bible, passage: v.ref } })}
                />
              ))}
              {!verses.found.length && (
                <li className="empty">No verse in this Bible has these words.</li>
              )}
              {verses.total > verses.found.length && (
                <li className="empty">{`${verses.total - verses.found.length} more: add a word to narrow it.`}</li>
              )}
            </ul>
          )}
          {!verses && !note && (
            <p className="empty">Type a reference to preview it, or words of a verse to find it.</p>
          )}
        </>
      )}
      {lib && tab === "media" && (
        <ul className="list">
          {media.map((p) => (
            <ItemRow
              key={p}
              icon={typeIcon("media", p)}
              title={name(p)}
              onPreview={() => run({ cmd: "preview", item: { media: p } })}
              onLive={() => takeLive({ media: p })}
            />
          ))}
          {!media.length && <li className="empty">No pictures or videos.</li>}
        </ul>
      )}
      {lib && tab === "presentations" && (
        <ul className="list">
          {presentations.map((p) => (
            <ItemRow
              key={p.id}
              icon={Presentation}
              title={p.title}
              onPreview={() => run({ cmd: "preview", item: { presentation: p.id } })}
              onLive={() => takeLive({ presentation: p.id })}
            />
          ))}
          {!presentations.length && <li className="empty">No presentations.</li>}
        </ul>
      )}
    </section>
  );
}

// ---- the speaker view and the alerts

/**
 * The speaker view: for the stage, the pulpit or the band, as the stage
 * display has it: the live slide large, the next one, the time, the
 * countdown and the stage message. Nothing to press.
 */
function SpeakerView({ s }: { s: RemoteState }) {
  const { slides, theme } = useSlides(s.live?.slides);
  const now = useClock();
  const index = s.live?.index ?? 0;
  const left = s.timerEndsAt
    ? Math.max(0, Math.round((s.timerEndsAt - now.getTime()) / 1000))
    : undefined;
  return (
    <main className="speaker" aria-label="Speaker view">
      <section className="speaker-now">
        <Monitor
          slide={slides[index] ?? null}
          theme={theme}
          mode={s.mode}
          logo={s.logo}
          live
          empty={s.live ? undefined : "Nothing on the output"}
        />
        <p className="speaker-title">
          {s.live ? `${s.live.title}, ${index + 1} of ${slides.length}` : "Nothing live"}
        </p>
      </section>
      <aside className="speaker-side">
        <div className="speaker-clock" data-testid="speaker-clock">
          {now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
        </div>
        {left !== undefined && (
          <div className={`speaker-timer${left === 0 ? " over" : ""}`} data-testid="speaker-timer">
            {clock(left)}
          </div>
        )}
        {s.stageMessage && <p className="speaker-message">{s.stageMessage}</p>}
        <div className="speaker-next">
          <span className="eyebrow">Next</span>
          <Monitor slide={s.next ?? null} theme={theme} empty="Nothing after this" />
        </div>
      </aside>
    </main>
  );
}

/** Alerts on the output, and the stage display's message and countdown (as the operator's Alerts). */
function AlertsSheet({ s, run, onClose }: { s: RemoteState; run: Run; onClose(): void }) {
  const [message, setMessage] = useState(s.alerts.message ?? "");
  const [nursery, setNursery] = useState(s.alerts.nursery ?? "");
  const [stage, setStage] = useState(s.stageMessage ?? "");
  const [minutes, setMinutes] = useState("5");
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [onClose]);
  const field = (
    label: string,
    input: ReactNode,
    action: string,
    on: boolean,
    submit: () => void,
    off: () => void,
    offLabel = "Off",
  ) => (
    <form
      className="field"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <span className="field-label">
        {label}
        {on && <span className="badge on">On</span>}
      </span>
      <div className="field-row">
        {input}
        <button type="submit" className="primary">
          {action}
        </button>
        <button type="button" disabled={!on} onClick={off}>
          {offLabel}
        </button>
      </div>
    </form>
  );
  return (
    <div className="sheet-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className="sheet" role="dialog" aria-modal="true" aria-label="Alerts">
        <header className="panel-head">
          <span className="title">Alerts</span>
          <button type="button" className="icon" aria-label="Close" onClick={onClose}>
            <X {...ICON} />
          </button>
        </header>
        <p className="sheet-section">On the output</p>
        {field(
          "Message",
          <input
            aria-label="Alert message"
            placeholder="The car ABC 123 has its lights on"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />,
          "Show",
          Boolean(s.alerts.message),
          () => run({ cmd: "alert", message, nursery: s.alerts.nursery }),
          () => run({ cmd: "alert", nursery: s.alerts.nursery }),
        )}
        {field(
          "Nursery number",
          <input
            aria-label="Nursery number"
            placeholder="123"
            inputMode="numeric"
            value={nursery}
            onChange={(e) => setNursery(e.target.value)}
          />,
          "Show",
          Boolean(s.alerts.nursery),
          () => run({ cmd: "alert", message: s.alerts.message, nursery }),
          () => run({ cmd: "alert", message: s.alerts.message }),
        )}
        <p className="sheet-section">On the stage display</p>
        {field(
          "Message",
          <input
            aria-label="Stage message"
            placeholder="5 minutes left"
            value={stage}
            onChange={(e) => setStage(e.target.value)}
          />,
          "Send",
          Boolean(s.stageMessage),
          () => run({ cmd: "stage", message: stage }),
          () => run({ cmd: "stage", message: "" }),
          "Clear",
        )}
        {field(
          "Countdown, in minutes",
          <input
            aria-label="Countdown minutes"
            inputMode="numeric"
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
          />,
          "Start countdown",
          Boolean(s.timerEndsAt),
          () => run({ cmd: "stage", minutes: Number(minutes) || 0 }),
          () => run({ cmd: "stage", minutes: 0 }),
          "Stop",
        )}
      </section>
    </div>
  );
}

// ---- pairing by the code

/** Not paired yet: the 6-digit code the presenting computer shows (its Remote panel), typed here. */
function PairScreen({ client, why }: { client: RemoteClient; why?: string }) {
  const [code, setCode] = useState("");
  const [trying, setTrying] = useState(false);
  const digits = code.replace(/\D/g, "");
  useEffect(() => setTrying(false), [why]);
  return (
    <main className="pair">
      <form
        className="panel pair-card"
        aria-label="Pair this device"
        onSubmit={(e) => {
          e.preventDefault();
          if (digits.length !== 6) return;
          setTrying(true);
          client.pairWith(digits);
        }}
      >
        <h1 className="pair-title">Pair this device</h1>
        <p className="muted">
          Enter the code shown on the presenting computer: <strong>Remote</strong>, in
          Presenter&apos;s top bar. This device stays paired after.
        </p>
        <input
          className="pair-code"
          aria-label="Pairing code"
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="000 000"
          maxLength={7}
          autoFocus
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/[^\d ]/g, ""))}
        />
        {why && (
          <p className="pair-why" role="alert">
            {why}
          </p>
        )}
        <button type="submit" className="primary" disabled={digits.length !== 6 || trying}>
          {trying ? "Pairing…" : "Pair"}
        </button>
      </form>
    </main>
  );
}

// ---- the page

/** The bar on top: the name, how it's connected, the speaker view and the alerts. */
function TopBar({
  conn,
  state,
  client,
  speaker,
  setSpeaker,
  onAlerts,
}: {
  conn: Connection;
  state?: RemoteState;
  client: RemoteClient;
  speaker: boolean;
  setSpeaker(on: boolean): void;
  onAlerts(): void;
}) {
  const device = new URLSearchParams(location.hash.slice(1)).get("device");
  const [tone, Icon, label]: [string, LucideIcon, string] =
    conn.phase === "in"
      ? conn.via === "online"
        ? ["online", Globe, "Online"]
        : ["ok", Wifi, "Local network"]
      : conn.phase === "out"
        ? ["bad", WifiOff, "Not let in"]
        : conn.phase === "code"
          ? ["wait", Wifi, "Not paired"]
          : conn.phase === "connecting"
            ? ["wait", Wifi, "Connecting"]
            : ["wait", WifiOff, conn.phase === "waiting" ? "Waiting" : "Reconnecting"];
  const alertsOn = Boolean(state && (state.alerts.message || state.alerts.nursery));
  return (
    <header className="top">
      <span className="wordmark">Presenter</span>
      <span className="eyebrow">Remote</span>
      <span
        className={`pill ${tone}`}
        data-testid="remote-route"
        title={
          conn.phase === "in"
            ? `${label} · controlling ${conn.computer ?? "the presenting computer"} · this device: ${conn.device.name}`
            : label
        }
      >
        <Icon {...ICON} size={14} />
        <span className="pill-text">
          {conn.phase === "in" ? `${label} · ${conn.computer ?? conn.device.name}` : label}
        </span>
      </span>
      {/* the website's page, the account having more than one computer with the remote on: another of them */}
      {client.onlinePage && found.computers.length > 1 && (
        <button
          type="button"
          className="link small"
          onClick={() => {
            location.hash = "choose";
            location.reload();
          }}
        >
          Switch computer
        </button>
      )}
      {/* online, from the website: the local network is only a link to tap (a page from the website can't reach it itself) */}
      {conn.phase === "in" && client.onlinePage && conn.lan?.[0] && device && (
        <a className="link small" href={`${conn.lan[0]}#device=${device}`}>
          Use the local network
        </a>
      )}
      <span className="spacer" />
      {state && (
        <>
          <button
            type="button"
            className="top-btn"
            aria-pressed={alertsOn}
            aria-label={alertsOn ? "Alerts (on)" : "Alerts"}
            onClick={onAlerts}
          >
            <Megaphone {...ICON} size={16} />
            <span className="top-btn-text">Alerts</span>
          </button>
          <button
            type="button"
            className="top-btn"
            aria-pressed={speaker}
            aria-label="Speaker"
            onClick={() => setSpeaker(!speaker)}
          >
            <Presentation {...ICON} size={16} />
            <span className="top-btn-text">Speaker</span>
          </button>
        </>
      )}
    </header>
  );
}

type PhoneView = "live" | "schedule" | "library" | "preview";
const PHONE_TABS: [PhoneView, string, LucideIcon][] = [
  ["live", "Live", MonitorPlay],
  ["schedule", "Schedule", ListMusic],
  ["library", "Library", BookOpen],
  ["preview", "Preview", Eye],
];
type SideView = "preview" | "schedule" | "library";

export function Remote({ client }: { client: RemoteClient }) {
  const [state, setState] = useState<RemoteState>();
  const [conn, setConn] = useState<Connection>({ phase: "connecting" });
  const [note, setNote] = useState<string>();
  const [view, setView] = useState<PhoneView>("live");
  const [side, setSide] = useState<SideView>("preview");
  const [sidebar, setSidebar] = useState<"schedule" | "library">("schedule");
  // the speaker view (for the stage), and the alerts sheet
  const [speaker, setSpeaker] = useState(
    () => new URLSearchParams(location.hash.slice(1)).get("view") === "speaker",
  );
  const [alerts, setAlerts] = useState(false);
  const layout = useLayout();
  /** Asked for a code last: the pairing screen stays while one is tried. */
  const pairing = useRef(false);
  if (conn.phase === "code") pairing.current = true;
  else if (conn.phase === "in" || conn.phase === "out") pairing.current = false;
  useEffect(() => {
    client.onState = (next) => {
      keepSlides(next.live?.slides);
      keepSlides(next.preview?.slides);
      setState(next);
    };
    client.onConnection = setConn;
    client.start();
  }, [client]);
  // a command not carried out: why, for a moment
  const say = (text: string) => {
    setNote(text);
    setTimeout(() => setNote((n) => (n === text ? undefined : n)), 3500);
  };
  const run: Run = (c) => void client.command(c).then((why) => why && say(why));
  /** Straight to the output, from its first slide (a row's play button). */
  const takeLive = (item: RemoteItem) => run({ cmd: "live-item", item });

  let banner: ReactNode = null;
  if (conn.phase === "connecting" && !state && !pairing.current)
    banner = <p className="banner">Connecting to Presenter…</p>;
  if (conn.phase === "lost") banner = <p className="banner warn">Not connected: trying again…</p>;
  if (conn.phase === "waiting")
    banner = (
      <p className="banner warn">The presenting computer isn&apos;t online now: waiting for it…</p>
    );
  if (conn.phase === "out")
    banner = (
      <p className="banner bad">
        {conn.why}{" "}
        {conn.reload && (
          <button type="button" onClick={() => location.reload()}>
            Reload
          </button>
        )}
      </p>
    );

  let main: ReactNode = null;
  // (kept while a code typed is tried: connecting again, it isn't gone)
  if (conn.phase === "code" || (pairing.current && conn.phase === "connecting"))
    main = <PairScreen client={client} why={conn.phase === "code" ? conn.why : undefined} />;
  else if (state && speaker) main = <SpeakerView s={state} />;
  else if (state && layout === "desktop")
    main = (
      <main className="desktop">
        <div className="sidebar">
          <div className="segmented" role="tablist" aria-label="Show">
            <button
              type="button"
              role="tab"
              aria-selected={sidebar === "schedule"}
              onClick={() => setSidebar("schedule")}
            >
              Schedule
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={sidebar === "library"}
              onClick={() => setSidebar("library")}
            >
              Library
            </button>
          </div>
          {sidebar === "schedule" ? (
            <SchedulePanel s={state} run={run} takeLive={takeLive} />
          ) : (
            <LibraryPanel client={client} run={run} takeLive={takeLive} />
          )}
        </div>
        <PreviewPanel s={state} run={run} />
        <LivePanel s={state} run={run} />
      </main>
    );
  else if (state && layout === "tablet")
    main = (
      <main className="tablet">
        <LivePanel s={state} run={run} />
        <div className="side">
          <div className="segmented" role="tablist" aria-label="Show">
            {(["preview", "schedule", "library"] as const).map((v) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={side === v}
                onClick={() => setSide(v)}
              >
                {v[0]!.toUpperCase() + v.slice(1)}
              </button>
            ))}
          </div>
          {side === "preview" && <PreviewPanel s={state} run={run} />}
          {side === "schedule" && <SchedulePanel s={state} run={run} takeLive={takeLive} />}
          {side === "library" && <LibraryPanel client={client} run={run} takeLive={takeLive} />}
        </div>
      </main>
    );
  else if (state)
    main = (
      <main className="phone">
        {view !== "live" && <LiveBar s={state} run={run} onOpen={() => setView("live")} />}
        {view === "live" && <LivePanel s={state} run={run} />}
        {view === "schedule" && <SchedulePanel s={state} run={run} takeLive={takeLive} />}
        {view === "library" && <LibraryPanel client={client} run={run} takeLive={takeLive} />}
        {view === "preview" && <PreviewPanel s={state} run={run} />}
      </main>
    );

  return (
    <div className={`remote ${layout}${speaker ? " speaking" : ""}`}>
      <TopBar
        conn={conn}
        state={state}
        client={client}
        speaker={speaker}
        setSpeaker={setSpeaker}
        onAlerts={() => setAlerts(true)}
      />
      {banner}
      {main}
      {state && layout === "phone" && !speaker && conn.phase !== "code" && (
        <nav className="tabbar" role="tablist" aria-label="Show">
          {PHONE_TABS.map(([v, label, Icon]) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={view === v}
              onClick={() => setView(v)}
            >
              <Icon {...ICON} size={20} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
      )}
      {state && alerts && <AlertsSheet s={state} run={run} onClose={() => setAlerts(false)} />}
      {note && (
        <p className="toast" role="status">
          {note}
        </p>
      )}
    </div>
  );
}

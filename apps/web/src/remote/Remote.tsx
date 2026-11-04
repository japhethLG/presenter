// The remote's page (docs/remote.md): what's on Live and Preview as they
// really look (drawn here, as the output draws them), the schedule and the
// library, and the operator's controls without the editing. One page for any
// screen: on a phone, Live and big Previous and Next with the rest under
// tabs; on a tablet or laptop, Preview and Live side by side over the
// schedule and the library, as the operator window has them.
import type { LiveTab, SlideContent, Theme } from "@ewport/core";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { clock, followedAt } from "../MediaPlayback.ts";
import { SlideView } from "../SlideView.tsx";
import type { RemoteClient, Connection } from "./client.ts";
import type { RemoteItem, RemoteLibrary, RemoteSlides, RemoteState } from "./protocol.ts";

/** A panel's slides, kept from the last time they came (the state leaves them out when unchanged). */
function useSlides(s: RemoteSlides | undefined) {
  const kept = useRef<{ key: string; slides: SlideContent[]; theme: Theme | null }>({ key: "", slides: [], theme: null });
  if (s && s.slides && s.key !== kept.current.key) kept.current = { key: s.key, slides: s.slides, theme: s.theme ?? null };
  return s ? kept.current : { key: "", slides: [], theme: null };
}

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

function Monitor({ slide, theme, mode, logo, live }: { slide: SlideContent | null; theme: Theme | null; mode?: RemoteState["mode"]; logo?: string; live?: boolean }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  return (
    <div className={`monitor ${live ? "on-air" : ""}`} ref={ref}>
      {w > 0 && <SlideView slide={slide} theme={theme} mode={mode} logo={logo} width={w} />}
    </div>
  );
}

function Strip({ slides, theme, index, onPick, label }: { slides: SlideContent[]; theme: Theme | null; index: number; onPick(i: number): void; label: string }) {
  const list = useRef<HTMLOListElement>(null);
  // (in braces: scrollIntoView returns a promise in newer browsers, and an effect may return only its cleanup)
  useEffect(() => {
    list.current?.children[index]?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [index, slides]);
  if (!slides.length) return null;
  return (
    <ol className="strip" ref={list} aria-label={label}>
      {slides.map((s, i) => (
        <li key={i}>
          <button type="button" className="thumb" aria-current={i === index} onClick={() => onPick(i)}>
            <span className="thumb-frame">
              <SlideView slide={s} theme={theme} width={136} still />
            </span>
            <span className="thumb-label">{s.label || i + 1}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}

function MediaControls({ media, run }: { media: NonNullable<RemoteState["media"]>; run: Run }) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!media.playing || media.at === undefined) return;
    const t = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(t);
  }, [media.playing, media.when]);
  const known = media.at !== undefined && (media.duration ?? 0) > 0;
  const at = known ? followedAt({ at: media.at!, duration: media.duration!, playing: media.playing, muted: media.muted, when: media.when! }) : 0;
  const off = !media.controllable;
  return (
    <div className="media" role="toolbar" aria-label="Video">
      <button type="button" disabled={off} onClick={() => run({ cmd: "media", action: media.playing ? "pause" : "play" })}>
        {media.playing ? "Pause" : "Play"}
      </button>
      <button type="button" disabled={off} onClick={() => run({ cmd: "media", action: "start" })} aria-label="Back to the start">
        ⟲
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
      <button type="button" disabled={off} onClick={() => run({ cmd: "media", action: media.muted ? "sound" : "mute" })}>
        {media.muted ? "Sound on" : "Mute"}
      </button>
    </div>
  );
}

type Run = (c: Parameters<RemoteClient["command"]>[0]) => void;

function LivePanel({ s, run, compact }: { s: RemoteState; run: Run; compact?: boolean }) {
  const { slides, theme } = useSlides(s.live?.slides);
  const index = s.live?.index ?? 0;
  const at = s.live ? { itemId: s.live.itemId, index } : undefined;
  const shownTabs = s.tabs.filter((t) => t.item);
  return (
    <section className="panel live" aria-label="Live">
      <header>
        <span className="eyebrow live-tag">Live</span>
        <span className="title">{s.live?.title ?? "Nothing live"}</span>
        {s.live && <span className="muted count">{`${index + 1} / ${slides.length}`}</span>}
      </header>
      {shownTabs.length > 1 && (
        <div className="tabs" role="tablist" aria-label="Live's tabs">
          {shownTabs.map((t) => (
            <button key={t.tab} type="button" role="tab" aria-selected={t.active} onClick={() => run({ cmd: "tab", tab: t.tab as LiveTab })} title={t.item}>
              {t.title}
            </button>
          ))}
        </div>
      )}
      <Monitor slide={slides[index] ?? null} theme={theme} mode={s.mode} logo={s.logo} live />
      <div className="step">
        <button type="button" className="prev" disabled={!s.live} onClick={() => run({ cmd: "prev", at })}>
          ‹ Previous
        </button>
        <button type="button" className="next" disabled={!s.live} onClick={() => run({ cmd: "next", at })}>
          Next ›
        </button>
      </div>
      <div className="modes">
        {(["black", "clear", "logo"] as const).map((m) => (
          <button key={m} type="button" aria-pressed={s.mode === m} onClick={() => run({ cmd: m })}>
            {m[0]!.toUpperCase() + m.slice(1)}
          </button>
        ))}
        {s.back && (
          <button type="button" className="back" onClick={() => run({ cmd: "back" })} title={`Back to ${s.back}`}>
            ‹ Back
          </button>
        )}
      </div>
      {s.media && <MediaControls media={s.media} run={run} />}
      {!compact && <Strip slides={slides} theme={theme} index={index} label="Live's slides" onPick={(i) => s.live && run({ cmd: "live-slide", itemId: s.live.itemId, index: i })} />}
    </section>
  );
}

function PreviewPanel({ s, run }: { s: RemoteState; run: Run }) {
  const { slides, theme } = useSlides(s.preview?.slides);
  const p = s.preview;
  return (
    <section className="panel preview" aria-label="Preview">
      <header>
        <span className="eyebrow">Preview</span>
        <span className="title">{p?.title ?? ""}</span>
      </header>
      <Monitor slide={p ? (slides[p.index] ?? null) : null} theme={theme} />
      <div className="bar">
        <span className="muted">{p ? (p.inSchedule ? "In the schedule" : "From the library") : "Pick something in the schedule or the library."}</span>
        <button type="button" className="primary" disabled={!p} onClick={() => p && run({ cmd: "go-live", itemId: p.itemId, index: p.index })}>
          Go live
        </button>
      </div>
      <Strip slides={slides} theme={theme} index={p?.index ?? 0} label="Preview's slides" onPick={(i) => p && run({ cmd: "preview-slide", itemId: p.itemId, index: i })} />
    </section>
  );
}

function SchedulePanel({ s, run }: { s: RemoteState; run: Run }) {
  return (
    <section className="panel schedule" aria-label="Schedule">
      <header>
        <span className="eyebrow">Schedule</span>
        <span className="title">{s.schedule.title}</span>
      </header>
      <ul className="list">
        {s.schedule.items.map((x) => (
          <li key={x.id}>
            <button type="button" aria-current={s.preview?.itemId === x.id} className={s.live?.itemId === x.id ? "is-live" : ""} onClick={() => run({ cmd: "preview", item: { schedule: x.id } })}>
              <span>{x.title}</span>
              {s.live?.itemId === x.id && <span className="live-mark">Live</span>}
            </button>
          </li>
        ))}
        {!s.schedule.items.length && <li className="muted empty">The schedule is empty.</li>}
      </ul>
    </section>
  );
}

type LibraryTab = "songs" | "scripture" | "media" | "presentations";
function LibraryPanel({ client, run }: { client: RemoteClient; run: Run }) {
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
        .then((l) => (setLib(l), setBible((b) => b ?? l.defaultBible ?? l.bibles[0]?.id)))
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
  const songs = useMemo(() => {
    if (!lib) return [];
    const needle = q.trim().toLowerCase();
    if (!needle) return lib.songs;
    const ids = new Set(lyrics ?? []);
    return lib.songs.filter((x) => x.title.toLowerCase().includes(needle) || ids.has(x.id));
  }, [lib, q, lyrics]);
  const findScripture = async (text: string) => {
    if (!bible || !text.trim()) return;
    const a = await client.ask<{ passage?: string; found?: { ref: string; text: string }[]; total?: number }>({ what: "scripture", bible, text }).catch((e: Error) => (setNote(e.message), undefined));
    if (!a) return;
    if (a.passage) {
      setVerses(undefined);
      run({ cmd: "preview", item: { scripture: { bible, passage: a.passage } } });
    } else setVerses({ found: a.found ?? [], total: a.total ?? 0 });
  };
  const preview = (item: RemoteItem) => run({ cmd: "preview", item });
  const name = (path: string) => path.split("/").pop() ?? path;
  return (
    <section className="panel library" aria-label="Library">
      <div className="tabs" role="tablist" aria-label="Library">
        {(["songs", "scripture", "media", "presentations"] as const).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
            {t[0]!.toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>
      {!lib && <p className="muted pad">Loading the library…</p>}
      {lib && tab === "songs" && (
        <>
          <input className="search" type="search" placeholder="Search titles and lyrics" aria-label="Search songs" value={q} onChange={(e) => setQ(e.target.value)} />
          <ul className="list">
            {songs.slice(0, 200).map((x) => (
              <li key={x.id}>
                <button type="button" onClick={() => preview({ song: x.id })}>
                  <span>{x.title}</span>
                  {x.author && <span className="muted">{x.author}</span>}
                </button>
              </li>
            ))}
            {!songs.length && <li className="muted empty">No song has that.</li>}
          </ul>
        </>
      )}
      {lib && tab === "scripture" && (
        <>
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              void findScripture(ref);
            }}
          >
            <select aria-label="Bible" value={bible ?? ""} onChange={(e) => setBible(e.target.value)}>
              {lib.bibles.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
            <input className="search" type="search" aria-label="Reference" placeholder="Jn 3:16, or words of a verse" value={ref} onChange={(e) => setRef(e.target.value)} />
            <button type="submit">Find</button>
          </form>
          {note && <p className="warn pad">{note}</p>}
          {verses && (
            <ul className="list">
              {verses.found.map((v) => (
                <li key={v.ref}>
                  <button type="button" className="verse" onClick={() => bible && preview({ scripture: { bible, passage: v.ref } })}>
                    <strong>{v.ref}</strong>
                    <span className="muted">{v.text}</span>
                  </button>
                </li>
              ))}
              {!verses.found.length && <li className="muted empty">No verse has these words.</li>}
            </ul>
          )}
        </>
      )}
      {lib && tab === "media" && (
        <ul className="list">
          {lib.media.map((p) => (
            <li key={p}>
              <button type="button" onClick={() => preview({ media: p })}>
                {name(p)}
              </button>
            </li>
          ))}
        </ul>
      )}
      {lib && tab === "presentations" && (
        <ul className="list">
          {lib.presentations.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => preview({ presentation: p.id })}>
                {p.title}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function useWide() {
  const query = "(min-width: 900px)";
  const [wide, setWide] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const on = () => setWide(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return wide;
}

export function Remote({ client }: { client: RemoteClient }) {
  const [state, setState] = useState<RemoteState>();
  const [conn, setConn] = useState<Connection>({ phase: "connecting" });
  const [note, setNote] = useState<string>();
  const [view, setView] = useState<"slides" | "schedule" | "library" | "preview">("slides");
  const wide = useWide();
  useEffect(() => {
    client.onState = setState;
    client.onConnection = setConn;
    client.start();
  }, [client]);
  // a command not carried out: why, for a moment
  const run: Run = (c) =>
    void client.command(c).then((why) => {
      if (!why) return;
      setNote(why);
      setTimeout(() => setNote((n) => (n === why ? undefined : n)), 3500);
    });

  let banner: ReactNode = null;
  if (conn.phase === "connecting" && !state) banner = <p className="banner">Connecting to Presenter…</p>;
  if (conn.phase === "lost") banner = <p className="banner warn">Not connected: trying again…</p>;
  if (conn.phase === "out")
    banner = (
      <p className="banner warn">
        {conn.why}{" "}
        {conn.reload && (
          <button type="button" onClick={() => location.reload()}>
            Reload
          </button>
        )}
      </p>
    );

  return (
    <div className={`remote ${wide ? "wide" : "narrow"}`}>
      <header className="top">
        <span className="wordmark">Presenter</span>
        <span className="eyebrow">Remote</span>
        <span className="spacer" />
        {state && !state.output && <span className="muted small">The output window is closed</span>}
        {conn.phase === "in" && <span className="muted small">{conn.device.name}</span>}
      </header>
      {banner}
      {note && (
        <p className="banner note" role="status">
          {note}
        </p>
      )}
      {state &&
        (wide ? (
          <main className="grid">
            <PreviewPanel s={state} run={run} />
            <LivePanel s={state} run={run} />
            <SchedulePanel s={state} run={run} />
            <LibraryPanel client={client} run={run} />
          </main>
        ) : (
          <main className="stack">
            <LivePanel s={state} run={run} compact={view !== "slides"} />
            <nav className="views" role="tablist" aria-label="Show">
              {(["slides", "schedule", "library", "preview"] as const).map((v) => (
                <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)}>
                  {v === "slides" ? "Slides" : v[0]!.toUpperCase() + v.slice(1)}
                </button>
              ))}
            </nav>
            {view === "schedule" && <SchedulePanel s={state} run={run} />}
            {view === "library" && <LibraryPanel client={client} run={run} />}
            {view === "preview" && <PreviewPanel s={state} run={run} />}
          </main>
        ))}
    </div>
  );
}

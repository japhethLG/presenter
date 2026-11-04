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
import { BookOpen, Eye, ListMusic, type LucideIcon, MonitorPlay } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Connection, RemoteClient } from "./client.ts";
import type { RemoteItem, RemoteState } from "@ewport/protocol";
import { keepSlides } from "./slides.ts";
import { type Run, ICON } from "./parts.ts";
import { PairScreen } from "./PairScreen.tsx";
import { SpeakerView } from "./SpeakerView.tsx";
import { SchedulePanel } from "./SchedulePanel.tsx";
import { LibraryPanel } from "./LibraryPanel.tsx";
import { PreviewPanel } from "./PreviewPanel.tsx";
import { LivePanel, LiveBar } from "./LivePanel.tsx";
import { TopBar } from "./TopBar.tsx";
import { AlertsSheet } from "./AlertsSheet.tsx";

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

// ---- the page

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

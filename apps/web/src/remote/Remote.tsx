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
import type { RemoteItem, RemoteState } from "@presenter/protocol";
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
import { Banner } from "./ui/Banner.tsx";
import { Button } from "./ui/Button.tsx";
import { cn } from "./ui/cn.ts";
import { Segment, Segmented } from "./ui/Segmented.tsx";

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
/** A tablet's panel beside Live: as tall as is left; tall enough, it scrolls in itself, the page doesn't. */
const SIDE_PANEL = "tall:flex-1 tall:overflow-y-auto";
/** A phone's schedule and library: the screen's height, less its bars. */
const PHONE_LIST_PANEL = "min-h-[calc(100dvh-var(--top)-var(--tabbar)-120px)]";

/** `speaker`: the speaker view (for the stage), as the address has it (src/router.tsx); `setSpeaker` changes it. */
export function Remote({
  client,
  speaker,
  setSpeaker,
}: {
  client: RemoteClient;
  speaker: boolean;
  setSpeaker(on: boolean): void;
}) {
  const [state, setState] = useState<RemoteState>();
  const [conn, setConn] = useState<Connection>({ phase: "connecting" });
  const [note, setNote] = useState<string>();
  const [view, setView] = useState<PhoneView>("live");
  const [side, setSide] = useState<SideView>("preview");
  const [sidebar, setSidebar] = useState<"schedule" | "library">("schedule");
  // the alerts sheet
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
    banner = <Banner>Connecting to Presenter…</Banner>;
  if (conn.phase === "lost") banner = <Banner tone="warn">Not connected: trying again…</Banner>;
  if (conn.phase === "waiting")
    banner = (
      <Banner tone="warn">The presenting computer isn&apos;t online now: waiting for it…</Banner>
    );
  if (conn.phase === "out")
    banner = (
      <Banner tone="bad">
        {conn.why}{" "}
        {conn.reload && (
          <Button type="button" onClick={() => location.reload()}>
            Reload
          </Button>
        )}
      </Banner>
    );

  let main: ReactNode = null;
  // (kept while a code typed is tried: connecting again, it isn't gone)
  if (conn.phase === "code" || (pairing.current && conn.phase === "connecting"))
    main = <PairScreen client={client} why={conn.phase === "code" ? conn.why : undefined} />;
  else if (state && speaker) main = <SpeakerView s={state} />;
  else if (state && layout === "desktop")
    main = (
      <main className="flex-1 min-h-0 grid grid-cols-[minmax(260px,320px)_minmax(0,1fr)_minmax(0,1fr)] gap-gutter p-gutter">
        <div className="flex flex-col gap-gutter min-h-0">
          <Segmented role="tablist" aria-label="Show">
            <Segment
              type="button"
              role="tab"
              aria-selected={sidebar === "schedule"}
              onClick={() => setSidebar("schedule")}
            >
              Schedule
            </Segment>
            <Segment
              type="button"
              role="tab"
              aria-selected={sidebar === "library"}
              onClick={() => setSidebar("library")}
            >
              Library
            </Segment>
          </Segmented>
          {sidebar === "schedule" ? (
            <SchedulePanel s={state} run={run} takeLive={takeLive} className="flex-1" />
          ) : (
            <LibraryPanel client={client} run={run} takeLive={takeLive} className="flex-1" />
          )}
        </div>
        <PreviewPanel s={state} run={run} className="overflow-y-auto" />
        <LivePanel s={state} run={run} className="overflow-y-auto" />
      </main>
    );
  else if (state && layout === "tablet")
    main = (
      <main className="flex-1 min-h-0 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-gutter pt-gutter pr-edge-r pb-edge-b pl-edge-l">
        <LivePanel s={state} run={run} className="tall:overflow-y-auto" />
        <div className="flex flex-col gap-gutter min-w-0 min-h-0">
          <Segmented role="tablist" aria-label="Show">
            {(["preview", "schedule", "library"] as const).map((v) => (
              <Segment
                key={v}
                type="button"
                role="tab"
                aria-selected={side === v}
                onClick={() => setSide(v)}
              >
                {v[0]!.toUpperCase() + v.slice(1)}
              </Segment>
            ))}
          </Segmented>
          {side === "preview" && <PreviewPanel s={state} run={run} className={SIDE_PANEL} />}
          {side === "schedule" && (
            <SchedulePanel s={state} run={run} takeLive={takeLive} className={SIDE_PANEL} />
          )}
          {side === "library" && (
            <LibraryPanel client={client} run={run} takeLive={takeLive} className={SIDE_PANEL} />
          )}
        </div>
      </main>
    );
  else if (state)
    main = (
      <main className="flex flex-col gap-gutter pt-gutter pr-edge-r pb-[calc(var(--tabbar)+var(--gutter)+env(safe-area-inset-bottom,0px))] pl-edge-l">
        {view !== "live" && <LiveBar s={state} run={run} onOpen={() => setView("live")} />}
        {view === "live" && <LivePanel s={state} run={run} />}
        {view === "schedule" && (
          <SchedulePanel s={state} run={run} takeLive={takeLive} className={PHONE_LIST_PANEL} />
        )}
        {view === "library" && (
          <LibraryPanel
            client={client}
            run={run}
            takeLive={takeLive}
            className={PHONE_LIST_PANEL}
          />
        )}
        {view === "preview" && <PreviewPanel s={state} run={run} />}
      </main>
    );

  return (
    <div
      data-layout={layout}
      className={cn(
        "min-h-full flex flex-col",
        layout === "desktop" && "h-dvh",
        layout === "tablet" && "tall:h-dvh",
      )}
    >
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
        <nav
          className="fixed z-10 inset-x-0 bottom-0 grid grid-cols-[repeat(4,1fr)] min-h-[calc(var(--tabbar)+env(safe-area-inset-bottom,0px))] pt-0 pr-[env(safe-area-inset-right,0px)] pb-[env(safe-area-inset-bottom,0px)] pl-[env(safe-area-inset-left,0px)] bg-[color-mix(in_srgb,var(--surface-1)_94%,transparent)] [backdrop-filter:blur(12px)] border-t border-t-line"
          role="tablist"
          aria-label="Show"
        >
          {PHONE_TABS.map(([v, label, Icon]) => (
            <Button
              key={v}
              variant="bare"
              type="button"
              role="tab"
              aria-selected={view === v}
              onClick={() => setView(v)}
              className="flex-col gap-0.75 min-h-tabbar p-0 rounded-none text-xs font-medium text-fg-subtle aria-selected:text-accent"
            >
              <Icon {...ICON} size={20} />
              <span>{label}</span>
            </Button>
          ))}
        </nav>
      )}
      {state && alerts && <AlertsSheet s={state} run={run} onClose={() => setAlerts(false)} />}
      {note && (
        <p
          className={cn(
            "fixed z-40 left-1/2 bottom-[calc(var(--gutter)+env(safe-area-inset-bottom,0px))] [transform:translateX(-50%)]",
            "max-w-[calc(100vw-2*var(--gutter))] m-0 px-3.5 py-2.5 rounded-lg bg-surface-3 border border-line-strong",
            "[box-shadow:0_8px_24px_rgb(0_0_0/0.5)]",
            layout === "phone" &&
              "bottom-[calc(var(--tabbar)+var(--gutter)+env(safe-area-inset-bottom,0px))]",
          )}
          role="status"
        >
          {note}
        </p>
      )}
    </div>
  );
}

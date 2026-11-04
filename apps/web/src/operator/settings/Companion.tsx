import { useEffect, useState } from "react";
import {
  askScreenRecording,
  companionDownloads,
  companionStatus,
  startCompanion,
  thisSystem,
  type CompanionDownloads,
  type CompanionStatus,
  type Downloads,
} from "../../shared/platform/companion.ts";
import { desktop } from "../../shared/platform/platform.ts";
import { Button, cn, TEXT } from "../../shared/ui/index.ts";
import { H3, ROW, SECTION } from "./classes.ts";

/**
 * A download (`.button-like` in `.companion-downloads`): a link that looks like a button, its
 * system over which computers it is for.
 */
const DOWNLOAD = cn(
  "inline-flex flex-col items-start gap-0.5 h-auto py-2 px-3 rounded-sm",
  "bg-surface-2 border border-line-strong text-md text-fg no-underline cursor-pointer whitespace-nowrap",
  "hover:bg-surface-3",
);

/** Asking for screen recording (`.companion-screen`): a note in the warning colour. */
const SCREEN_NOTE = cn(
  "flex flex-col gap-2 py-2.5 px-3 rounded-md",
  "border border-[color:color-mix(in_srgb,var(--warn)_40%,var(--border))]",
  "bg-[color:color-mix(in_srgb,var(--warn)_8%,transparent)]",
);

/**
 * Settings, Companion app: whether Presenter Companion runs on this computer
 * (and which Office apps it found), starting it, and on the website its
 * downloads and the desktop app's, the one for this computer's system first.
 */
export function CompanionSettings() {
  const [status, setStatus] = useState<CompanionStatus | null | "checking">("checking");
  const [downloads, setDownloads] = useState<CompanionDownloads | null | "checking">("checking");
  const [starting, setStarting] = useState(false);
  const check = () => {
    setStatus("checking");
    void companionStatus(1500, { asked: true }).then(setStatus);
  };
  useEffect(() => {
    check();
    void companionDownloads().then(setDownloads);
  }, []);

  const start = async () => {
    setStarting(true);
    setStatus(await startCompanion());
    setStarting(false);
  };
  const found = (s: CompanionStatus) =>
    [
      s.office.powerpoint ? "PowerPoint found" : "PowerPoint not found",
      s.office.word ? "Word found" : "Word not found",
    ].join(", ");
  const system = thisSystem();
  /** An app's downloads, a button each, this computer's system first. */
  const buttons = (files: Downloads | undefined, slot: string) => {
    const list = [
      { system: "mac", label: "Mac with Apple chip", note: "M1 and later", file: files?.mac },
      { system: "mac", label: "Mac with Intel chip", note: "earlier Macs", file: files?.macIntel },
      { system: "windows", label: "Windows", note: "Windows 10 and 11", file: files?.windows },
    ].filter((d) => d.file);
    list.sort((a, b) => Number(b.system === system) - Number(a.system === system));
    return (
      <div data-slot={slot} className="flex flex-wrap gap-2">
        {list.map((d) => (
          <a key={d.label} className={DOWNLOAD} href={`download/${d.file}`} download>
            {d.label}
            <span className={TEXT.muted}>{d.note}</span>
          </a>
        ))}
      </div>
    );
  };
  const ready = downloads && downloads !== "checking" ? downloads : null;

  return (
    <section data-slot="settings-section" className={SECTION} aria-label="Companion app">
      <p className={TEXT.muted}>
        Presenter Companion is a small app that runs in the background on this computer, for this
        website and the desktop app: it plays PowerPoint presentations in PowerPoint itself, with
        everything they do, and edits PowerPoint and Word files in their own apps.
      </p>
      <h3 className={H3}>On this computer</h3>
      <p className="text-md" data-testid="companion-status">
        {status === "checking"
          ? "Checking…"
          : status
            ? `Running: ${status.app === "Presenter" ? "Presenter" : "Presenter Companion"} ${status.version}. ${found(status)}.`
            : starting
              ? "Starting it…"
              : desktop
                ? "Not running: start it, and this app installs it first if it isn't there."
                : "Not running on this computer, or this browser hasn't been allowed to reach it."}
      </p>
      {status && status !== "checking" && status.pictures && status.screenRecording === false && (
        <div className={SCREEN_NOTE} data-testid="companion-screen">
          <p className="m-0">
            To play PowerPoint&rsquo;s slideshows on the output, Presenter Companion has to be
            allowed to record the screen: in System Settings, Privacy &amp; Security, Screen &amp;
            System Audio Recording. macOS then asks to quit and reopen it. Till then, the output
            shows the slides as pictures.
          </p>
          <div className={ROW}>
            <Button type="button" onClick={() => void askScreenRecording().then(check, check)}>
              Allow screen recording…
            </Button>
            <Button type="button" onClick={check}>
              Check again
            </Button>
          </div>
        </div>
      )}
      {status !== "checking" && !status && (
        <div className={ROW}>
          <Button type="button" onClick={() => void start()} disabled={starting}>
            Start the companion
          </Button>
          <Button type="button" onClick={check} disabled={starting}>
            Check again
          </Button>
        </div>
      )}
      {desktop ? (
        <p className={TEXT.muted}>
          This app carries the companion: it installs it, or a newer one over an older one, and
          starts it.
        </p>
      ) : (
        <>
          <p className={TEXT.muted}>
            Chrome asks once to let this site reach apps on this computer: allow it, or the
            companion can't be reached.
          </p>
          <h3 className={H3}>
            Download the companion
            {ready && <span className={TEXT.muted}>version {ready.version}</span>}
          </h3>
          {downloads === "checking" ? null : ready &&
            (ready.mac || ready.macIntel || ready.windows) ? (
            buttons(ready, "companion-downloads")
          ) : (
            <p className={TEXT.muted}>The downloads aren't on this server.</p>
          )}
          <ul className={cn(TEXT.muted, "flex flex-col gap-1.5 pl-4.5")}>
            <li>
              <strong>Mac:</strong> open the disk image and drag Presenter Companion to
              Applications, then open it. The first time, macOS says it can't check the app: in
              System Settings, Privacy &amp; Security, choose Open Anyway. It asks to record the
              screen (for PowerPoint's slideshow): allow it.
            </li>
            <li>
              <strong>Windows:</strong> unzip it anywhere and run Presenter Companion.exe. The first
              time, Windows SmartScreen warns: choose More info, then Run anyway.
            </li>
            <li>From then on it starts with the computer and waits in the menu bar or the tray.</li>
          </ul>
          {ready?.desktop && (
            <>
              <h3 className={H3}>The desktop app</h3>
              <p className={TEXT.muted}>
                Presenter as an app of its own, with the companion in it: it installs the companion,
                or a newer one over an older one.
              </p>
              {buttons(ready.desktop, "desktop-downloads")}
            </>
          )}
        </>
      )}
    </section>
  );
}

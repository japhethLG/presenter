import { useEffect, useState } from "react";
import { askScreenRecording, companionDownloads, companionStatus, startCompanion, thisSystem, type CompanionDownloads, type CompanionStatus } from "../companion.ts";
import { desktop } from "../platform.ts";

/**
 * Settings, Companion app: whether the companion runs on this computer (and
 * which Office apps it found), starting it, and its downloads, the one for
 * this computer's system first.
 */
export function CompanionSettings() {
  const [status, setStatus] = useState<CompanionStatus | null | "checking">("checking");
  const [downloads, setDownloads] = useState<CompanionDownloads | null | "checking">("checking");
  const [starting, setStarting] = useState(false);
  const check = () => (setStatus("checking"), void companionStatus(1500, { asked: true }).then(setStatus));
  useEffect(() => {
    check();
    void companionDownloads().then(setDownloads);
  }, []);

  const start = async () => {
    setStarting(true);
    setStatus(await startCompanion());
    setStarting(false);
  };
  const found = (s: CompanionStatus) => [s.office.powerpoint ? "PowerPoint found" : "PowerPoint not found", s.office.word ? "Word found" : "Word not found"].join(", ");
  const system = thisSystem();
  const files =
    downloads && downloads !== "checking"
      ? [
          { system: "mac", label: "Mac with Apple chip", note: "M1 and later", file: downloads.mac },
          { system: "mac", label: "Mac with Intel chip", note: "earlier Macs", file: downloads.macIntel },
          { system: "windows", label: "Windows", note: "Windows 10 and 11", file: downloads.windows },
        ].filter((d) => d.file)
      : [];
  files.sort((a, b) => Number(b.system === system) - Number(a.system === system));

  return (
    <section className="settings-section" aria-label="Companion app">
      <p className="muted">
        The companion is Presenter's desktop app, running in the background for this website: it plays PowerPoint presentations in PowerPoint itself, with everything they do, and edits PowerPoint and
        Word files in their own apps.
      </p>
      <h3>On this computer</h3>
      <p className="companion-status" data-testid="companion-status">
        {status === "checking"
          ? "Checking…"
          : status
            ? `${desktop ? "This app is the companion" : `Running: Presenter ${status.version}`}. ${found(status)}.`
            : starting
              ? "Starting it…"
              : "Not running on this computer, or this browser hasn't been allowed to reach it."}
      </p>
      {status && status !== "checking" && status.pictures && status.screenRecording === false && (
        <div className="companion-screen" data-testid="companion-screen">
          <p>
            To play PowerPoint&rsquo;s slideshows on the output, Presenter has to be allowed to record the screen: in System Settings, Privacy &amp; Security, Screen &amp; System Audio Recording.
            macOS then asks to quit and reopen it. Till then, the output shows the slides as pictures.
          </p>
          <div className="row">
            <button type="button" onClick={() => void askScreenRecording().then(check, check)}>
              Allow screen recording…
            </button>
            <button type="button" onClick={check}>
              Check again
            </button>
          </div>
        </div>
      )}
      {!desktop && status !== "checking" && !status && (
        <div className="row">
          <button type="button" onClick={() => void start()} disabled={starting}>
            Start the companion
          </button>
          <button type="button" onClick={check} disabled={starting}>
            Check again
          </button>
        </div>
      )}
      {!desktop && <p className="muted">Chrome asks once to let this site reach apps on this computer: allow it, or the companion can't be reached.</p>}
      <h3>Download{downloads && downloads !== "checking" && <span className="muted">version {downloads.version}</span>}</h3>
      {downloads === "checking" ? null : files.length ? (
        <div className="companion-downloads">
          {files.map((d) => (
            <a key={d.label} className="button-like" href={`download/${d.file}`} download>
              {d.label}
              <span className="muted">{d.note}</span>
            </a>
          ))}
        </div>
      ) : (
        <p className="muted">The downloads aren't on this server.</p>
      )}
      <ul className="muted companion-steps">
        <li>
          <strong>Mac:</strong> open the disk image and drag Presenter to Applications, then open it. The first time, macOS says it can't check the app: in System Settings, Privacy &amp; Security,
          choose Open Anyway. It asks to let Presenter record the screen (for PowerPoint's slideshow): allow it.
        </li>
        <li>
          <strong>Windows:</strong> unzip it anywhere and run Presenter.exe. The first time, Windows SmartScreen warns: choose More info, then Run anyway.
        </li>
        <li>From then on it starts with the computer and waits in the menu bar or the tray.</li>
      </ul>
    </section>
  );
}

import { useEffect, useRef, useState } from "react";
import { Laptop, Layers, Monitor, Star, SunMoon, UserRound, X, type LucideIcon } from "lucide-react";
import { placeWindow, screenKey, screenName, type LiveTabGrouping, type ScreenInfo, type WindowKind } from "@ewport/core";
import { desktop } from "../platform.ts";
import { canPlace, getScreens, type Screens } from "../screens.ts";
import { device, saveDevice, type DeviceSettings } from "../store.ts";
import { applyAppearance } from "./appearance.ts";
import { AccountSettings } from "./Account.tsx";
import { CompanionSettings } from "./Companion.tsx";
import { MediaPicker } from "./MediaPicker.tsx";
import { ICON, IconButton } from "./ui.tsx";

export type SettingsSection = "account" | "logo" | "live" | "appearance" | "screens" | "companion";
const SECTIONS: { id: SettingsSection; label: string; icon: LucideIcon }[] = [
  { id: "account", label: "Account", icon: UserRound },
  { id: "logo", label: "Logo", icon: Star },
  { id: "live", label: "Live's tabs", icon: Layers },
  { id: "appearance", label: "Appearance", icon: SunMoon },
  { id: "screens", label: "Screens", icon: Monitor },
  { id: "companion", label: "Companion app", icon: Laptop },
];
/** The section shown last, shown again next time. */
let lastSection: SettingsSection = "account";

/** The account (kept on the server), and this computer's own settings (never synced: every computer has its own screens). */
export function Settings({
  section: asked,
  logo,
  media,
  onLogo,
  onUpload,
  liveTabs,
  onLiveTabs,
  onClose,
}: {
  section?: SettingsSection;
  /** The logo's media path, and the library's media to pick another from. */
  logo: string | undefined;
  media: string[];
  onLogo(path: string | undefined): void;
  onUpload(files: File[]): Promise<string[]>;
  /** How Live's tabs put songs and verses: together (Words) or apart. */
  liveTabs: LiveTabGrouping;
  onLiveTabs(grouping: LiveTabGrouping): void;
  onClose(): void;
}) {
  const [section, setSection] = useState(asked ?? lastSection);
  const [d, setD] = useState(device);
  const change = (next: DeviceSettings) => {
    saveDevice(next);
    setD(next);
  };
  const show = (s: SettingsSection) => setSection((lastSection = s));
  // Escape closes it wherever the focus is (after a file dialog it is on the page, not in here)
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal settings" role="dialog" aria-label="Settings">
        <header>
          <h2>Settings</h2>
          <span className="spacer" />
          <IconButton icon={X} label="Close" autoFocus onClick={onClose} />
        </header>
        <div className="settings-split">
          <nav className="settings-nav" aria-label="Settings sections">
            {SECTIONS.map(({ id, label, icon: Icon }) => (
              <button key={id} type="button" aria-current={section === id || undefined} onClick={() => show(id)}>
                <Icon {...ICON} aria-hidden /> {label}
              </button>
            ))}
          </nav>
          <div className="settings-body">
            {section === "account" && <AccountSettings />}
            {section === "logo" && (
              <section className="settings-section" aria-label="Logo">
                <h3>
                  Logo <span className="scope">Every computer on the account</span>
                </h3>
                <p className="muted">What the Logo button (L) shows on the output in place of the slides: your church's logo, or a welcome picture.</p>
                <MediaPicker
                  kind="image"
                  value={logo ?? ""}
                  media={media}
                  label="a logo"
                  onUpload={onUpload}
                  onChange={onLogo}
                  extra={
                    logo && (
                      <button type="button" onClick={() => onLogo(undefined)}>
                        Remove
                      </button>
                    )
                  }
                />
              </section>
            )}
            {section === "live" && (
              <section className="settings-section" aria-label="Live's tabs">
                <h3>
                  Live&apos;s tabs <span className="scope">Every computer on the account</span>
                </h3>
                <p className="muted">
                  Each kind of thing that goes live has a tab in Live, which keeps what it showed last and where: a verse shown in the middle of the sermon leaves the sermon&apos;s slides where they
                  were. Back (Backspace) returns to the tab on the output before; 1, 2, 3 pick a tab.
                </p>
                <div className="segmented" role="radiogroup" aria-label="Songs and verses">
                  {(
                    [
                      ["words", "Songs and verses together (Words)"],
                      ["apart", "Songs and verses apart (Songs, Bible)"],
                    ] as const
                  ).map(([g, label]) => (
                    <button key={g} type="button" role="radio" aria-checked={liveTabs === g} onClick={() => onLiveTabs(g)}>
                      {label}
                    </button>
                  ))}
                </div>
                <p className="muted">Presentations (PowerPoint, PDFs and documents) and Media (pictures and videos) each have their own tab.</p>
              </section>
            )}
            {section === "appearance" && (
              <section className="settings-section" aria-label="Appearance">
                <h3>
                  Appearance <span className="scope">This computer</span>
                </h3>
                <div className="segmented" role="radiogroup" aria-label="Appearance">
                  {(["dark", "light", "system"] as const).map((a) => (
                    <button key={a} type="button" role="radio" aria-checked={(d.appearance ?? "dark") === a} onClick={() => (change({ ...d, appearance: a }), applyAppearance(a))}>
                      {a === "system" ? "Match the computer" : a[0]!.toUpperCase() + a.slice(1)}
                    </button>
                  ))}
                </div>
                <p className="muted">For the operator window. The output and stage display always show the slides as they are.</p>
              </section>
            )}
            {section === "screens" && <ScreenSettings d={d} change={change} />}
            {section === "companion" && <CompanionSettings />}
          </div>
        </div>
      </div>
    </div>
  );
}

const WINDOWS: { kind: WindowKind; label: string; key: "outputScreen" | "stageScreen" }[] = [
  { kind: "output", label: "Output (the audience screen)", key: "outputScreen" },
  { kind: "stage", label: "Stage display", key: "stageScreen" },
];

function ScreenSettings({ d, change }: { d: DeviceSettings; change(d: DeviceSettings): void }) {
  // undefined while looking; null when the browser can't say (yet)
  const [found, setFound] = useState<Screens | null | undefined>(undefined);
  useEffect(() => void getScreens(false).then(setFound), []);
  const where = (s: ScreenInfo | null, all: ScreenInfo[]) => (s ? screenName(s, all.indexOf(s)) : "a window on this screen");

  return (
    <section className="settings-section" aria-label="Screens">
      <h3>
        Screens <span className="scope">This computer</span>
      </h3>
      {found === undefined ? null : !found ? (
        canPlace() ? (
          <div className="settings-note">
            <p className="muted">To open the output and stage display on your other screens, the browser needs your permission to see them.</p>
            <button type="button" onClick={() => void getScreens(true).then(setFound)}>
              Find my screens
            </button>
          </div>
        ) : (
          <p className="muted">This browser can't put windows on other screens; Chrome and Edge can. The output opens in a window: drag it to the projector and click it to fill the screen.</p>
        )
      ) : (
        <>
          <p className="muted">
            {found.screens.length === 1 ? "One screen found. " : `${found.screens.length} screens found. `}
            Automatic puts the output on a screen other than this one, and the stage display on the next.
          </p>
          {WINDOWS.map(({ kind, label, key }) => {
            // where automatic would put it, given the other window's choice
            const auto = placeWindow(kind, found.screens, found.operator, { output: kind === "stage" ? d.outputScreen : undefined });
            return (
              <label key={kind} className="field settings-field">
                <span>{label}</span>
                <select value={d[key] ?? ""} onChange={(e) => change({ ...d, [key]: e.target.value || undefined })}>
                  <option value="">Automatic: {where(auto, found.screens)}</option>
                  {found.screens.map((s, i) => (
                    <option key={screenKey(s)} value={screenKey(s)}>
                      {screenName(s, i)}
                      {found.operator && screenKey(found.operator) === screenKey(s) ? ", this screen" : ""}
                    </option>
                  ))}
                  <option value="window">A window on this screen</option>
                </select>
              </label>
            );
          })}
          <p className="muted">{desktop ? "Changes apply the next time the window opens." : "Changes apply the next time the window opens. The browser may ask for a click to fill the screen."}</p>
        </>
      )}
      <label className="check">
        <input type="checkbox" checked={d.outputOnLive !== false} onChange={(e) => change({ ...d, outputOnLive: e.target.checked })} /> Open the output when something goes live
      </label>
      <label className="check">
        <input type="checkbox" checked={Boolean(d.stageOnLive)} onChange={(e) => change({ ...d, stageOnLive: e.target.checked })} /> Open the stage display when something goes live
      </label>
      <label className="check">
        <input type="checkbox" checked={d.liveSlideshows !== false} onChange={(e) => change({ ...d, liveSlideshows: e.target.checked })} /> Play PowerPoint animations on the output
      </label>
      <label className="check">
        <input type="checkbox" disabled={d.liveSlideshows === false} checked={Boolean(d.libreOfficeSlideshows)} onChange={(e) => change({ ...d, libreOfficeSlideshows: e.target.checked })} /> Play them
        in LibreOffice where PowerPoint can't
      </label>
      <p className="muted">
        PowerPoint plays the presentation itself, through the companion app. LibreOffice, in Chrome and Edge, plays most of it. Otherwise, and while one opens, the output shows its slides as pictures.
      </p>
    </section>
  );
}

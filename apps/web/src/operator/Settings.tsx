import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { placeWindow, screenKey, screenName, type ScreenInfo, type WindowKind } from "@ewport/core";
import { desktop } from "../platform.ts";
import { canPlace, getScreens, type Screens } from "../screens.ts";
import { device, saveDevice, type DeviceSettings } from "../store.ts";
import { applyAppearance } from "./appearance.ts";
import { IconButton } from "./ui.tsx";

/** This computer's settings: never synced, since every computer has its own screens. */
export function Settings({ onClose }: { onClose(): void }) {
  const [d, setD] = useState(device);
  const change = (next: DeviceSettings) => {
    saveDevice(next);
    setD(next);
  };
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal settings" role="dialog" aria-label="Settings" onKeyDown={(e) => e.key === "Escape" && onClose()}>
        <header>
          <h2>Settings</h2>
          <span className="muted">This computer only</span>
          <span className="spacer" />
          <IconButton icon={X} label="Close" autoFocus onClick={onClose} />
        </header>
        <div className="settings-body">
          <section className="settings-section" aria-label="Appearance">
            <h3>Appearance</h3>
            <div className="segmented" role="radiogroup" aria-label="Appearance">
              {(["dark", "light", "system"] as const).map((a) => (
                <button
                  key={a}
                  type="button"
                  role="radio"
                  aria-checked={(d.appearance ?? "dark") === a}
                  onClick={() => (change({ ...d, appearance: a }), applyAppearance(a))}
                >
                  {a === "system" ? "Match the computer" : a[0]!.toUpperCase() + a.slice(1)}
                </button>
              ))}
            </div>
            <p className="muted">For the operator window. The output and stage display always show the slides as they are.</p>
          </section>
          <ScreenSettings d={d} change={change} />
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
      <h3>Screens</h3>
      {found === undefined ? null : !found ? (
        canPlace() ? (
          <div className="settings-note">
            <p className="muted">To open the output and stage display on your other screens, the browser needs your permission to see them.</p>
            <button type="button" onClick={() => void getScreens(true).then(setFound)}>Find my screens</button>
          </div>
        ) : (
          <p className="muted">
            This browser can't put windows on other screens; Chrome and Edge can. The output opens in a window: drag it to the projector and click it to fill the screen.
          </p>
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
                <select
                  value={d[key] ?? ""}
                  onChange={(e) => change({ ...d, [key]: e.target.value || undefined })}
                >
                  <option value="">Automatic: {where(auto, found.screens)}</option>
                  {found.screens.map((s, i) => (
                    <option key={screenKey(s)} value={screenKey(s)}>
                      {screenName(s, i)}{found.operator && screenKey(found.operator) === screenKey(s) ? ", this screen" : ""}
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
    </section>
  );
}

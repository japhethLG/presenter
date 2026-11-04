// Live controls: stepping, Black/Clear/Logo, the transition.
import { ChevronLeft, ChevronRight, Undo2, X } from "lucide-react";
import { TRANSITIONS, type TransitionKind } from "@ewport/core";
import type { OutputMode } from "../../shared/platform/platform.ts";
import { IconButton, Kbd } from "../../shared/ui/index.ts";
import { useOperatorContext } from "../state/OperatorContext.tsx";

const MODES: { mode: Exclude<OutputMode, "normal">; label: string; key: string }[] = [
  { mode: "black", label: "Black", key: "B" },
  { mode: "clear", label: "Clear", key: "C" },
  { mode: "logo", label: "Logo", key: "L" },
];

export function LiveControls() {
  const op = useOperatorContext();
  const t = op.liveState.transition;
  return (
    <>
      <div className="button-group">
        <IconButton
          icon={ChevronLeft}
          label="Previous slide"
          disabled={!op.live || !op.presenting}
          onClick={() => op.step(-1)}
        />
        <IconButton
          icon={ChevronRight}
          label="Next slide"
          disabled={!op.live || !op.presenting}
          onClick={() => op.step(1)}
        />
      </div>
      <div className="button-group modes">
        {MODES.map(({ mode, label, key }) => (
          <button
            key={mode}
            type="button"
            className="mode-btn"
            disabled={!op.presenting}
            aria-label={label}
            aria-pressed={op.mode === mode}
            aria-keyshortcuts={key}
            title={
              mode === "logo" && !op.settings.logo
                ? `${label} (${key}): no logo chosen yet; click to choose one`
                : `${label} (${key})`
            }
            // with no logo to show, the button leads to where one is chosen
            onClick={() =>
              mode === "logo" && !op.settings.logo && op.mode !== "logo"
                ? op.setSettingsOpen("logo")
                : op.toggle(mode)
            }
          >
            {label} <Kbd>{key}</Kbd>
          </button>
        ))}
      </div>
      {/* Live empty: the output shows nothing, without having to show something else first */}
      <IconButton
        icon={X}
        label="Take off: Live is empty"
        disabled={!op.live}
        onClick={() => op.setLive(null)}
      />
      <IconButton
        icon={Undo2}
        label={
          op.backTo
            ? `Back to ${op.backTo.item.title}, as it was left (Backspace)`
            : "Back: to the tab on the output before (Backspace)"
        }
        aria-keyshortcuts="Backspace"
        disabled={!op.backTo}
        onClick={op.back}
      />
      <span className="spacer" />
      <div className="transition-picker">
        <select
          aria-label="Transition"
          title="Transition"
          value={`${t.kind}:${t.direction}`}
          onChange={(e) => {
            const [kind, direction] = e.target.value.split(":") as [TransitionKind, string];
            op.saveSettings({ ...op.settings, transition: { ...t, kind, direction } });
          }}
        >
          {(Object.keys(TRANSITIONS) as TransitionKind[]).flatMap((kind) => {
            const { title, directions } = TRANSITIONS[kind];
            return (directions.length ? directions : [""]).map((d) => (
              <option key={`${kind}:${d}`} value={`${kind}:${d}`}>
                {d ? `${title} ${d}` : title}
              </option>
            ));
          })}
        </select>
        <label className="suffix-input" title="Transition duration">
          <input
            aria-label="Transition duration (ms)"
            type="number"
            min={0}
            step={100}
            value={t.durationMs}
            onChange={(e) =>
              op.saveSettings({
                ...op.settings,
                transition: { ...t, durationMs: Math.max(0, Number(e.target.value)) },
              })
            }
          />
          <span>ms</span>
        </label>
      </div>
    </>
  );
}

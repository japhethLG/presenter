// Live controls: stepping, Black/Clear/Logo, the transition.
import { ChevronLeft, ChevronRight, Undo2, X } from "lucide-react";
import { TRANSITIONS, type TransitionKind } from "@presenter/core";
import type { OutputMode } from "../../shared/platform/platform.ts";
import { Button, IconButton, Input, Kbd, Select, Spacer } from "../../shared/ui/index.ts";
import { useOperatorContext } from "../state/OperatorContext.tsx";

/**
 * Black, Clear and Logo: on, the live red (lighter under the pointer, also pressed; pressed without
 * the pointer, the button's pressed grey, as the old rules had it), its key in white.
 */
const MODE = [
  "gap-2 pr-2 pl-2.5",
  "aria-pressed:bg-live-fill aria-pressed:border-live-fill aria-pressed:text-white",
  "aria-pressed:enabled:hover:bg-live-hover aria-pressed:enabled:active:bg-surface-4",
  "aria-pressed:enabled:hover:active:bg-live-hover",
].join(" ");
const MODE_KEY = [
  "group-aria-pressed/button:bg-transparent group-aria-pressed/button:bg-position-[0_0]",
  "group-aria-pressed/button:border-[rgb(255_255_255/0.4)] group-aria-pressed/button:text-white",
].join(" ");

const MODES: { mode: Exclude<OutputMode, "normal">; label: string; key: string }[] = [
  { mode: "black", label: "Black", key: "B" },
  { mode: "clear", label: "Clear", key: "C" },
  { mode: "logo", label: "Logo", key: "L" },
];

/** The unit at a number field's end, over the field (its padding leaves room). */
export const SUFFIX =
  "absolute right-2 top-[50%] [transform:translateY(-50%)] text-fg-subtle text-sm pointer-events-none";

export function LiveControls() {
  const op = useOperatorContext();
  const t = op.liveState.transition;
  return (
    <>
      <div className="flex gap-0.5">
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
      <div className="flex gap-0.5">
        {MODES.map(({ mode, label, key }) => (
          <Button
            key={mode}
            type="button"
            className={MODE}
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
            {label} <Kbd className={MODE_KEY}>{key}</Kbd>
          </Button>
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
      <Spacer />
      <div className="flex gap-1 min-w-0">
        <Select
          className="min-w-0 max-w-[150px]"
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
        </Select>
        {/* biome-ignore lint/a11y/noLabelWithoutControl: the control is Input, an <input> inside the label */}
        <label className="relative flex" title="Transition duration">
          <Input
            className="w-[76px] pr-[26px]"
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
          <span className={SUFFIX}>ms</span>
        </label>
      </div>
    </>
  );
}

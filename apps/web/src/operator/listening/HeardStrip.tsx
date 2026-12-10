// Listening for verses: what was heard, as verses to preview.
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { passageRef } from "@presenter/core";
import { type AutopilotState, heardItem } from "./useAutopilot.ts";
import { shownVerse } from "../state/shownVerse.ts";
import { Button, cn, IconButton } from "../../shared/ui/index.ts";
import { BAR_BUTTON } from "../layout/barButton.ts";
import { useOperatorContext } from "../state/OperatorContext.tsx";
import type { Listening, Heard } from "./useListening.ts";

const KIND_LABEL: Record<Heard["kind"], string> = {
  reference: "said",
  chapter: "chapter",
  verse: "verse",
  quote: "quoted",
};

/** A quiet line of text in the strip (the library's hint); `warn` in the warning colour. */
const HINT = "text-fg-subtle py-2 px-3 text-sm";
const WARN = cn(HINT, "text-warn");
/** Autopilot on: an accent outline and text, the text lighter under the pointer as any bar button's. */
const AUTOPILOT =
  "aria-pressed:border-accent aria-pressed:text-accent aria-pressed:enabled:hover:text-fg";

export function HeardStrip({
  listening,
  autopilot,
}: {
  listening: Listening & { bible?: import("@presenter/core").EwBible };
  autopilot: AutopilotState;
}) {
  const op = useOperatorContext();
  const { bible } = listening;
  const item = (s: Heard) => heardItem(s, bible);
  const { state, progress } = listening;
  const { options, pending } = autopilot;
  // the countdown to the verse autopilot shows next
  const [clock, setClock] = useState(Date.now);
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(() => setClock(Date.now()), 250);
    return () => clearInterval(t);
  }, [pending]);
  return (
    <div
      className="[grid-row:2] flex items-center gap-2 min-h-8 px-2 bg-surface-1 border-b border-b-surface-0 min-w-0"
      role="region"
      aria-label="Heard"
    >
      <span className="flex items-center gap-2 flex-none">
        {state === "listening" ? (
          <span
            className="block w-11 h-1 rounded-[2px] bg-surface-3 overflow-hidden"
            title={listening.microphone || "Microphone"}
            aria-label="Microphone level"
          >
            <span
              className="block h-full bg-accent [transition:width_0.1s_linear]"
              style={{ width: `${Math.round(listening.level * 100)}%` }}
            />
          </span>
        ) : state === "loading" ? (
          <span className={HINT}>
            {progress?.total
              ? `Downloading the speech model… ${Math.round((progress.loaded / progress.total) * 100)}%`
              : "Getting ready to listen…"}
          </span>
        ) : (
          <span className={WARN}>{listening.message ?? "Listening stopped."}</span>
        )}
      </span>
      <div
        className="flex items-center gap-1.5 flex-auto min-w-0 overflow-x-auto [scrollbar-width:none]"
        role="list"
        aria-label="Verses heard"
      >
        {listening.suggestions.length === 0 && state === "listening" && (
          <span
            data-slot="heard-words"
            className={cn(HINT, "whitespace-nowrap overflow-hidden text-ellipsis")}
            title={listening.words}
          >
            {listening.words ? `“…${listening.words.slice(-90)}”` : "Listening…"}
          </span>
        )}
        {listening.suggestions.map((s) => {
          const it = item(s);
          return (
            <Button
              key={s.id}
              type="button"
              role="listitem"
              className="inline-flex items-baseline gap-1.5 flex-none h-6 px-2 first:border-accent"
              title={`Heard: “${s.words}”. Click to preview; double-click to go live.`}
              disabled={!it}
              onClick={() => {
                if (it) {
                  op.setPreview({ item: it, index: 0 });
                  shownVerse(it);
                }
              }}
              onDoubleClick={() => {
                if (it) {
                  op.goLive(it, 0);
                  shownVerse(it);
                }
              }}
            >
              <span className="font-semibold">
                {bible ? passageRef(s.passage, bible.books) : ""}
              </span>
              <span data-slot="heard-kind" className="text-xs text-fg-subtle">
                {KIND_LABEL[s.kind]}
              </span>
            </Button>
          );
        })}
      </div>
      {pending && (
        <span
          className="inline-flex items-center gap-1.5 flex-none text-xs text-fg-muted whitespace-nowrap"
          role="status"
        >
          {pending.passage} {options.to === "live" ? "to the output" : "to Preview"} in{" "}
          {Math.max(0, Math.ceil((pending.until - clock) / 1000))} s
          <Button type="button" variant="ghost" className={BAR_BUTTON} onClick={autopilot.cancel}>
            Cancel
          </Button>
        </span>
      )}
      <Button
        type="button"
        variant="ghost"
        className={cn(BAR_BUTTON, AUTOPILOT)}
        aria-pressed={options.on}
        title={
          options.on
            ? `Autopilot: verses said go ${options.to === "live" ? "to the output" : "to Preview"} by themselves. Click to pause.`
            : "Autopilot is off: verses heard wait for a click. Click to turn it on."
        }
        onClick={() => autopilot.set({ ...options, on: !options.on })}
      >
        Autopilot
      </Button>
      {listening.behind && (
        <span className={WARN} title="Some speech was skipped: this computer couldn't keep up">
          Falling behind
        </span>
      )}
      {listening.suggestions.length > 0 && (
        <Button type="button" variant="ghost" className={BAR_BUTTON} onClick={listening.clear}>
          Clear
        </Button>
      )}
      {state === "failed" && (
        <Button type="button" variant="ghost" className={BAR_BUTTON} onClick={listening.start}>
          Try again
        </Button>
      )}
      <IconButton icon={X} label="Stop listening" onClick={listening.stop} />
    </div>
  );
}

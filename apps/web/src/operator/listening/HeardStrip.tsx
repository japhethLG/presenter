// Listening for verses: what was heard, as verses to preview.
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { passageRef } from "@ewport/core";
import { type AutopilotState, heardItem } from "./useAutopilot.ts";
import { shownVerse } from "../state/shownVerse.ts";
import { IconButton } from "../../shared/ui/index.ts";
import { useOperatorContext } from "../state/OperatorContext.tsx";
import type { Listening, Heard } from "./useListening.ts";

const KIND_LABEL: Record<Heard["kind"], string> = {
  reference: "said",
  chapter: "chapter",
  verse: "verse",
  quote: "quoted",
};

export function HeardStrip({
  listening,
  autopilot,
}: {
  listening: Listening & { bible?: import("@ewport/core").EwBible };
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
    <div className="heard-strip" role="region" aria-label="Heard">
      <span className="heard-status">
        {state === "listening" ? (
          <span
            className="heard-level"
            title={listening.microphone || "Microphone"}
            aria-label="Microphone level"
          >
            <span style={{ width: `${Math.round(listening.level * 100)}%` }} />
          </span>
        ) : state === "loading" ? (
          <span className="hint">
            {progress?.total
              ? `Downloading the speech model… ${Math.round((progress.loaded / progress.total) * 100)}%`
              : "Getting ready to listen…"}
          </span>
        ) : (
          <span className="hint warn">{listening.message ?? "Listening stopped."}</span>
        )}
      </span>
      <div className="heard-list" role="list" aria-label="Verses heard">
        {listening.suggestions.length === 0 && state === "listening" && (
          <span className="hint heard-words" title={listening.words}>
            {listening.words ? `“…${listening.words.slice(-90)}”` : "Listening…"}
          </span>
        )}
        {listening.suggestions.map((s) => {
          const it = item(s);
          return (
            <button
              key={s.id}
              type="button"
              role="listitem"
              className="heard-chip"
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
              <span className="heard-ref">{bible ? passageRef(s.passage, bible.books) : ""}</span>
              <span className="heard-kind">{KIND_LABEL[s.kind]}</span>
            </button>
          );
        })}
      </div>
      {pending && (
        <span className="heard-next" role="status">
          {pending.passage} {options.to === "live" ? "to the output" : "to Preview"} in{" "}
          {Math.max(0, Math.ceil((pending.until - clock) / 1000))} s
          <button type="button" className="bar-btn" onClick={autopilot.cancel}>
            Cancel
          </button>
        </span>
      )}
      <button
        type="button"
        className={`bar-btn heard-autopilot ${options.on ? "on" : ""}`}
        aria-pressed={options.on}
        title={
          options.on
            ? `Autopilot: verses said go ${options.to === "live" ? "to the output" : "to Preview"} by themselves. Click to pause.`
            : "Autopilot is off: verses heard wait for a click. Click to turn it on."
        }
        onClick={() => autopilot.set({ ...options, on: !options.on })}
      >
        Autopilot
      </button>
      {listening.behind && (
        <span className="hint warn" title="Some speech was skipped: this computer couldn't keep up">
          Falling behind
        </span>
      )}
      {listening.suggestions.length > 0 && (
        <button type="button" className="bar-btn" onClick={listening.clear}>
          Clear
        </button>
      )}
      {state === "failed" && (
        <button type="button" className="bar-btn" onClick={listening.start}>
          Try again
        </button>
      )}
      <IconButton icon={X} label="Stop listening" onClick={listening.stop} />
    </div>
  );
}

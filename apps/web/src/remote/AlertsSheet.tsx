import { X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import type { RemoteState } from "@ewport/protocol";
import { type Run, ICON } from "./parts.ts";

/** Alerts on the output, and the stage display's message and countdown (as the operator's Alerts). */
export function AlertsSheet({ s, run, onClose }: { s: RemoteState; run: Run; onClose(): void }) {
  const [message, setMessage] = useState(s.alerts.message ?? "");
  const [nursery, setNursery] = useState(s.alerts.nursery ?? "");
  const [stage, setStage] = useState(s.stageMessage ?? "");
  const [minutes, setMinutes] = useState("5");
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [onClose]);
  const field = (
    label: string,
    input: ReactNode,
    action: string,
    on: boolean,
    submit: () => void,
    off: () => void,
    offLabel = "Off",
  ) => (
    <form
      className="field"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <span className="field-label">
        {label}
        {on && <span className="badge on">On</span>}
      </span>
      <div className="field-row">
        {input}
        <button type="submit" className="primary">
          {action}
        </button>
        <button type="button" disabled={!on} onClick={off}>
          {offLabel}
        </button>
      </div>
    </form>
  );
  return (
    <div className="sheet-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className="sheet" role="dialog" aria-modal="true" aria-label="Alerts">
        <header className="panel-head">
          <span className="title">Alerts</span>
          <button type="button" className="icon" aria-label="Close" onClick={onClose}>
            <X {...ICON} />
          </button>
        </header>
        <p className="sheet-section">On the output</p>
        {field(
          "Message",
          <input
            aria-label="Alert message"
            placeholder="The car ABC 123 has its lights on"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />,
          "Show",
          Boolean(s.alerts.message),
          () => run({ cmd: "alert", message, nursery: s.alerts.nursery }),
          () => run({ cmd: "alert", nursery: s.alerts.nursery }),
        )}
        {field(
          "Nursery number",
          <input
            aria-label="Nursery number"
            placeholder="123"
            inputMode="numeric"
            value={nursery}
            onChange={(e) => setNursery(e.target.value)}
          />,
          "Show",
          Boolean(s.alerts.nursery),
          () => run({ cmd: "alert", message: s.alerts.message, nursery }),
          () => run({ cmd: "alert", message: s.alerts.message }),
        )}
        <p className="sheet-section">On the stage display</p>
        {field(
          "Message",
          <input
            aria-label="Stage message"
            placeholder="5 minutes left"
            value={stage}
            onChange={(e) => setStage(e.target.value)}
          />,
          "Send",
          Boolean(s.stageMessage),
          () => run({ cmd: "stage", message: stage }),
          () => run({ cmd: "stage", message: "" }),
          "Clear",
        )}
        {field(
          "Countdown, in minutes",
          <input
            aria-label="Countdown minutes"
            inputMode="numeric"
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
          />,
          "Start countdown",
          Boolean(s.timerEndsAt),
          () => run({ cmd: "stage", minutes: Number(minutes) || 0 }),
          () => run({ cmd: "stage", minutes: 0 }),
          "Stop",
        )}
      </section>
    </div>
  );
}

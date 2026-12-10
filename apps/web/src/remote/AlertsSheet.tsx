import { X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import type { RemoteState } from "@presenter/protocol";
import { type Run, ICON } from "./parts.ts";
import { Badge } from "./ui/Badge.tsx";
import { Button } from "./ui/Button.tsx";
import { cn } from "./ui/cn.ts";
import { Input } from "./ui/Field.tsx";
import { PanelHead, PanelTitle } from "./ui/Panel.tsx";
import { EYEBROW } from "./ui/text.ts";

/** A field's text and its buttons: on one line, or on the narrowest phones the text above them. */
const ROW_INPUT = "flex-1 narrower:flex-[1_0_100%]";
const ROW_BUTTON = "flex-none narrower:flex-1";
const SECTION = cn(EYEBROW, "mt-1 mx-0 mb-0");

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
      className="flex flex-col gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <span className="flex items-center gap-2 text-md text-fg-muted">
        {label}
        {on && <Badge tone="on">On</Badge>}
      </span>
      <div className="flex gap-1.5 narrower:flex-wrap">
        {input}
        <Button type="submit" variant="primary" className={ROW_BUTTON}>
          {action}
        </Button>
        <Button type="button" className={ROW_BUTTON} disabled={!on} onClick={off}>
          {offLabel}
        </Button>
      </div>
    </form>
  );
  return (
    <div
      className="fixed z-30 inset-0 flex items-center justify-center p-gutter bg-[rgb(0_0_0/0.55)] in-data-[layout=phone]:items-end in-data-[layout=phone]:p-0"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <section
        className={cn(
          "w-[min(460px,100%)] max-h-[calc(100dvh-2*var(--gutter))] overflow-y-auto flex flex-col gap-3 p-3.5",
          "bg-surface-1 border border-line-strong rounded-[12px] [box-shadow:0_20px_48px_rgb(0_0_0/0.6)]",
          // a phone: a sheet from the bottom
          "in-data-[layout=phone]:w-full in-data-[layout=phone]:max-h-[88dvh] in-data-[layout=phone]:rounded-[14px_14px_0_0]",
          "in-data-[layout=phone]:pb-[calc(14px+env(safe-area-inset-bottom,0px))]",
        )}
        role="dialog"
        aria-modal="true"
        aria-label="Alerts"
      >
        <PanelHead>
          <PanelTitle className="text-xl">Alerts</PanelTitle>
          <Button size="icon" type="button" aria-label="Close" onClick={onClose}>
            <X {...ICON} />
          </Button>
        </PanelHead>
        <p className={SECTION}>On the output</p>
        {field(
          "Message",
          <Input
            className={ROW_INPUT}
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
          <Input
            className={ROW_INPUT}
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
        <p className={SECTION}>On the stage display</p>
        {field(
          "Message",
          <Input
            className={ROW_INPUT}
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
          <Input
            className={ROW_INPUT}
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

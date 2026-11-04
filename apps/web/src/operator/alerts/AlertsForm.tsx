import { Button, FieldRow, Input, PopoverBody, TEXT } from "../../shared/ui/index.ts";
import { SUFFIX } from "../live/LiveControls.tsx";
import { useOperatorContext } from "../state/OperatorContext.tsx";

export function AlertsForm() {
  const op = useOperatorContext();
  const {
    alerts,
    setAlerts,
    drafts,
    setDrafts,
    stageMessage,
    setStageMessage,
    timerEndsAt,
    setTimerEndsAt,
  } = op;
  return (
    <PopoverBody>
      <section>
        <h3>Message on the output</h3>
        <FieldRow
          as="form"
          onSubmit={(e) => {
            e.preventDefault();
            setAlerts({ ...alerts, message: drafts.message.trim() || undefined });
          }}
        >
          <Input
            aria-label="Alert message"
            placeholder="The car ABC 123 has its lights on"
            value={drafts.message}
            onChange={(e) => setDrafts({ ...drafts, message: e.target.value })}
          />
          <Button type="submit">Show</Button>
          <Button
            type="button"
            disabled={!alerts.message}
            onClick={() => setAlerts({ ...alerts, message: undefined })}
          >
            Hide
          </Button>
        </FieldRow>
      </section>
      <section>
        <h3>Nursery number</h3>
        <FieldRow
          as="form"
          onSubmit={(e) => {
            e.preventDefault();
            setAlerts({ ...alerts, nursery: drafts.nursery.trim() || undefined });
          }}
        >
          <Input
            aria-label="Nursery number"
            placeholder="123"
            value={drafts.nursery}
            onChange={(e) => setDrafts({ ...drafts, nursery: e.target.value })}
          />
          <Button type="submit">Show</Button>
          <Button
            type="button"
            disabled={!alerts.nursery}
            onClick={() => setAlerts({ ...alerts, nursery: undefined })}
          >
            Hide
          </Button>
        </FieldRow>
      </section>
      <section>
        <h3>Message to the stage display only</h3>
        <FieldRow
          as="form"
          onSubmit={(e) => {
            e.preventDefault();
            setStageMessage(drafts.stage.trim());
          }}
        >
          <Input
            aria-label="Stage message"
            placeholder="5 minutes left"
            value={drafts.stage}
            onChange={(e) => setDrafts({ ...drafts, stage: e.target.value })}
          />
          <Button type="submit">Send</Button>
          <Button type="button" disabled={!stageMessage} onClick={() => setStageMessage("")}>
            Clear
          </Button>
        </FieldRow>
      </section>
      <section>
        <h3>Countdown on the stage display</h3>
        <FieldRow
          as="form"
          onSubmit={(e) => {
            e.preventDefault();
            if (Number(drafts.timer) > 0)
              setTimerEndsAt(Date.now() + Number(drafts.timer) * 60_000);
          }}
        >
          {/* biome-ignore lint/a11y/noLabelWithoutControl: the control is Input, an <input> inside the label */}
          <label className="relative flex flex-1">
            <Input
              className="w-full pr-9"
              aria-label="Countdown minutes"
              type="number"
              min={1}
              step={1}
              placeholder="5"
              value={drafts.timer}
              onChange={(e) => setDrafts({ ...drafts, timer: e.target.value })}
            />
            <span className={SUFFIX}>min</span>
          </label>
          <Button type="submit">Start</Button>
          <Button type="button" disabled={!timerEndsAt} onClick={() => setTimerEndsAt(undefined)}>
            Stop
          </Button>
        </FieldRow>
        {timerEndsAt && (
          <p className={TEXT.muted}>
            Ends at{" "}
            {new Date(timerEndsAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          </p>
        )}
      </section>
    </PopoverBody>
  );
}

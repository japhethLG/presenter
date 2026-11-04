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
    <div className="popover-body">
      <section>
        <h3>Message on the output</h3>
        <form
          className="field-row"
          onSubmit={(e) => {
            e.preventDefault();
            setAlerts({ ...alerts, message: drafts.message.trim() || undefined });
          }}
        >
          <input
            aria-label="Alert message"
            placeholder="The car ABC 123 has its lights on"
            value={drafts.message}
            onChange={(e) => setDrafts({ ...drafts, message: e.target.value })}
          />
          <button type="submit">Show</button>
          <button
            type="button"
            disabled={!alerts.message}
            onClick={() => setAlerts({ ...alerts, message: undefined })}
          >
            Hide
          </button>
        </form>
      </section>
      <section>
        <h3>Nursery number</h3>
        <form
          className="field-row"
          onSubmit={(e) => {
            e.preventDefault();
            setAlerts({ ...alerts, nursery: drafts.nursery.trim() || undefined });
          }}
        >
          <input
            aria-label="Nursery number"
            placeholder="123"
            value={drafts.nursery}
            onChange={(e) => setDrafts({ ...drafts, nursery: e.target.value })}
          />
          <button type="submit">Show</button>
          <button
            type="button"
            disabled={!alerts.nursery}
            onClick={() => setAlerts({ ...alerts, nursery: undefined })}
          >
            Hide
          </button>
        </form>
      </section>
      <section>
        <h3>Message to the stage display only</h3>
        <form
          className="field-row"
          onSubmit={(e) => {
            e.preventDefault();
            setStageMessage(drafts.stage.trim());
          }}
        >
          <input
            aria-label="Stage message"
            placeholder="5 minutes left"
            value={drafts.stage}
            onChange={(e) => setDrafts({ ...drafts, stage: e.target.value })}
          />
          <button type="submit">Send</button>
          <button type="button" disabled={!stageMessage} onClick={() => setStageMessage("")}>
            Clear
          </button>
        </form>
      </section>
      <section>
        <h3>Countdown on the stage display</h3>
        <form
          className="field-row"
          onSubmit={(e) => {
            e.preventDefault();
            if (Number(drafts.timer) > 0)
              setTimerEndsAt(Date.now() + Number(drafts.timer) * 60_000);
          }}
        >
          <label className="suffix-input grow">
            <input
              aria-label="Countdown minutes"
              type="number"
              min={1}
              step={1}
              placeholder="5"
              value={drafts.timer}
              onChange={(e) => setDrafts({ ...drafts, timer: e.target.value })}
            />
            <span>min</span>
          </label>
          <button type="submit">Start</button>
          <button type="button" disabled={!timerEndsAt} onClick={() => setTimerEndsAt(undefined)}>
            Stop
          </button>
        </form>
        {timerEndsAt && (
          <p className="muted">
            Ends at{" "}
            {new Date(timerEndsAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          </p>
        )}
      </section>
    </div>
  );
}

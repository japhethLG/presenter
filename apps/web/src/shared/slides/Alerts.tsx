import type { LiveState } from "../platform/platform.ts";

/** The alerts over the output: a message band along the bottom, a nursery number in the corner. */
export function AlertsOverlay({ alerts }: { alerts: LiveState["alerts"] }) {
  return (
    <div className="alerts" aria-live="polite">
      {alerts?.nursery && (
        <div className="alert nursery">
          <span>Nursery</span>
          <strong>{alerts.nursery}</strong>
        </div>
      )}
      {alerts?.message && <div className="alert message">{alerts.message}</div>}
    </div>
  );
}

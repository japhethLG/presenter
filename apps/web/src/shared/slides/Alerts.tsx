import type { LiveState } from "../platform/platform.ts";

/** An alert, faded in (@keyframes alert-in, in styles/screens.css). */
const ALERT = "absolute [animation:alert-in_0.4s_ease-out]";

/** The alerts over the output: a message band along the bottom, a nursery number in the corner; scaled with the output's height (cqh, of output/Output.tsx's frame). */
export function AlertsOverlay({ alerts }: { alerts: LiveState["alerts"] }) {
  return (
    <div
      data-slot="alerts"
      className="pointer-events-none absolute inset-0 z-10 font-bold text-white [font-family:Tahoma,_Verdana,_sans-serif]"
      aria-live="polite"
    >
      {alerts?.nursery && (
        <div
          data-slot="alert"
          data-kind="nursery"
          className={`${ALERT} top-[3cqh] right-[2cqw] flex items-baseline gap-[1.2cqw] rounded-[1cqh] bg-[#b3261e] px-[2cqw] py-[1cqh] text-[length:3cqh]`}
        >
          <span>Nursery</span>
          <strong className="text-[length:6cqh]">{alerts.nursery}</strong>
        </div>
      )}
      {alerts?.message && (
        <div
          data-slot="alert"
          data-kind="message"
          className={`${ALERT} right-0 bottom-0 left-0 bg-[rgba(0,0,0,0.78)] px-[3cqw] py-[1.2cqh] text-center text-[length:5cqh]`}
        >
          {alerts.message}
        </div>
      )}
    </div>
  );
}

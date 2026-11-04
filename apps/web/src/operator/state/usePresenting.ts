// One presenting window per browser (docs/remote.md, phase 1).
import { useCallback, useEffect, useRef, useState } from "react";

/** The Web Lock the presenting operator window holds (one per browser). */
const PRESENTING = "presenter-presenting";

/**
 * Of the operator windows open in one browser, one presents (a Web Lock,
 * PRESENTING): it alone drives the output, opens its windows, writes the
 * History and runs the remote. The others show what it shows, as Live is
 * mirrored to them, and are as the planner until one takes over (`takeOver`),
 * where it is; the presenting one closed, the next takes over by itself.
 */
export function usePresenting({ planner }: { planner: boolean }) {
  const [presenting, setPresenting] = useState(!planner && typeof navigator.locks === "undefined");
  /** Not driving the output: the planner, or an operator window while another presents. */
  const passive = planner || !presenting;
  const lock = useRef<{ waiting?: AbortController; release?: () => void; gone?: boolean }>({});
  const acquire = useCallback((steal = false) => {
    if (typeof navigator.locks === "undefined") return;
    // a wait in the queue gives way to taking it now
    lock.current.waiting?.abort();
    const waiting = new AbortController();
    if (!steal) lock.current.waiting = waiting;
    const held = () => {
      lock.current.waiting = undefined;
      setPresenting(true);
      return new Promise<void>((release) => (lock.current.release = release));
    };
    void (
      steal
        ? navigator.locks.request(PRESENTING, { steal: true }, held)
        : navigator.locks.request(PRESENTING, { signal: waiting.signal }, held)
    ).catch(() => {
      // given up for a take-over of this window's own: nothing; taken over by another: waits its turn again
      if (waiting.signal.aborted || lock.current.gone) return;
      setPresenting(false);
      acquire();
    });
  }, []);
  useEffect(() => {
    if (planner) return;
    lock.current.gone = false;
    acquire();
    return () => {
      lock.current.gone = true;
      lock.current.waiting?.abort();
      lock.current.release?.();
    };
  }, [acquire, planner]);
  /** This window presents from now on, where the one presenting was. */
  const takeOver = () => acquire(true);
  return { presenting, passive, takeOver };
}

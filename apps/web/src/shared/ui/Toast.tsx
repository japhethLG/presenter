import { useEffect, useRef, useState } from "react";

export type Tone = "info" | "error";

/** One message at a time, at the bottom of the window; it goes after a few seconds. */
export function Toast({ text, tone, onDone }: { text: string; tone: Tone; onDone(): void }) {
  const [hover, setHover] = useState(false);
  // the timer runs from when the message appears, however often the window redraws meanwhile
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (!text || hover) return;
    const timer = setTimeout(() => done.current(), tone === "error" ? 10_000 : 6_000);
    return () => clearTimeout(timer);
  }, [text, tone, hover]);
  if (!text) return null;
  return (
    <div
      className={`toast ${tone}`}
      role={tone === "error" ? "alert" : "status"}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <span>{text}</span>
      <button type="button" className="toast-close" aria-label="Dismiss" onClick={onDone}>
        ×
      </button>
    </div>
  );
}

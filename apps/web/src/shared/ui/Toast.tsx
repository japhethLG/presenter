import { cva } from "class-variance-authority";
import { type HTMLAttributes, type Ref, useEffect, useRef, useState } from "react";
import { BUTTON_BASE } from "./Button.tsx";
import { BG_CLEAR } from "./classes.ts";
import { cn } from "./cn.ts";

export type Tone = "info" | "error";

const toast = cva(
  [
    "fixed left-[50%] bottom-4 [transform:translateX(-50%)] z-30 flex items-center gap-3",
    "max-w-[min(720px,calc(100vw_-_32px))] py-2 pr-2 pl-3.5 bg-surface-3 rounded-md",
    "[box-shadow:var(--shadow)] text-md [animation:toast-in_160ms_ease-out]",
  ].join(" "),
  {
    variants: {
      tone: {
        info: "",
        // a red edge on the left
        error: "[box-shadow:var(--shadow),inset_3px_0_0_var(--live)]",
      },
    },
  },
);

/** The close button: the `button` rule, made small and borderless. */
const CLOSE = cn(
  BUTTON_BASE,
  BG_CLEAR,
  "w-6 h-6 p-0 border-0 border-none border-current text-fg-muted text-[16px]",
);

/**
 * One message at a time, at the bottom of the window; it goes after a few seconds (the old
 * `.toast`; its keyframes, `toast-in`, are in operator/styles.css). Tests find it by `data-slot="toast"`.
 */
export function Toast({
  text,
  tone,
  onDone,
  className,
  ...rest
}: {
  text: string;
  tone: Tone;
  onDone(): void;
  ref?: Ref<HTMLDivElement>;
} & Omit<HTMLAttributes<HTMLDivElement>, "role">) {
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
      data-slot="toast"
      className={cn(toast({ tone }), className)}
      role={tone === "error" ? "alert" : "status"}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      {...rest}
    >
      <span>{text}</span>
      <button type="button" className={CLOSE} aria-label="Dismiss" onClick={onDone}>
        ×
      </button>
    </div>
  );
}

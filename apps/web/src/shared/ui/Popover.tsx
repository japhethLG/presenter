import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useDismiss } from "./useDismiss.ts";

/** A panel that drops down from the top bar; it closes on Escape or a click elsewhere. */
export function Popover({
  label,
  open,
  onClose,
  children,
  anchor,
  align = "end",
  className,
}: {
  label: string;
  open: boolean;
  onClose(): void;
  children: ReactNode;
  anchor: React.RefObject<HTMLElement | null>;
  /** Which edge of the anchor it lines up with. */
  align?: "start" | "end";
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // a click on the button that opened it is left to that button (it toggles)
  useDismiss(open, [ref, anchor], onClose);
  const [pos, setPos] = useState<React.CSSProperties | null>(null);
  useLayoutEffect(() => {
    if (!open || !anchor.current) return;
    const r = anchor.current.getBoundingClientRect();
    setPos(
      align === "start"
        ? { top: r.bottom + 6, left: Math.max(8, r.left) }
        : { top: r.bottom + 6, right: Math.max(8, innerWidth - r.right) },
    );
  }, [open, anchor, align]);
  if (!open) return null;
  return (
    <div
      className={`popover ${className ?? ""}`}
      role="dialog"
      aria-label={label}
      ref={ref}
      style={pos ?? undefined}
    >
      {children}
    </div>
  );
}

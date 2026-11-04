import { useState } from "react";
import { cn } from "../../shared/ui/index.ts";

/** A 1 px divider with a wider grab area; dragging it reports the pointer position. */
export function Splitter({
  axis,
  label,
  onMove,
}: {
  axis: "x" | "y";
  label: string;
  onMove(e: PointerEvent): void;
}) {
  const [dragging, setDragging] = useState(false);
  return (
    <div
      className={cn(
        // a wider grab area than the line: 3 px either side
        "relative z-3 bg-surface-0 touch-none hover:bg-accent after:content-[''] after:absolute",
        axis === "x"
          ? "cursor-col-resize after:[inset:0_-3px]"
          : "cursor-row-resize after:[inset:-3px_0]",
        dragging && "bg-accent",
      )}
      role="separator"
      aria-orientation={axis === "x" ? "vertical" : "horizontal"}
      aria-label={label}
      onPointerDown={(e) => {
        e.preventDefault();
        const el = e.currentTarget;
        el.setPointerCapture(e.pointerId);
        setDragging(true);
        const move = (ev: PointerEvent) => onMove(ev);
        const up = () => {
          el.removeEventListener("pointermove", move);
          el.removeEventListener("pointerup", up);
          setDragging(false);
        };
        el.addEventListener("pointermove", move);
        el.addEventListener("pointerup", up);
      }}
    />
  );
}

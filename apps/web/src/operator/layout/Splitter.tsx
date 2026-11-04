import { useState } from "react";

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
      className={`splitter ${axis} ${dragging ? "dragging" : ""}`}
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

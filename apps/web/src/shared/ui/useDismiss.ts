import { useEffect } from "react";

/** Closes something when a click lands outside all of `refs`, or on Escape. */
export function useDismiss(
  open: boolean,
  refs: React.RefObject<HTMLElement | null>[],
  close: () => void,
) {
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) =>
      !refs.some((r) => r.current?.contains(e.target as Node)) && close();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    addEventListener("mousedown", onDown);
    addEventListener("keydown", onKey);
    return () => {
      removeEventListener("mousedown", onDown);
      removeEventListener("keydown", onKey);
    };
  }, [open, close]); // eslint-disable-line react-hooks/exhaustive-deps
}

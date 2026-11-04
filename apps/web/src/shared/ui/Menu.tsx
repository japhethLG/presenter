import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { useDismiss } from "./useDismiss.ts";
import { ICON } from "./icon.ts";

export type MenuEntry =
  | {
      label: string;
      icon?: LucideIcon;
      hint?: string;
      disabled?: boolean;
      danger?: boolean;
      onSelect(): void;
    }
  | "separator";

/** A button that opens a list of actions. Arrow keys move through it; Escape closes it. */
export function Menu({
  trigger,
  label,
  entries,
  align = "start",
  className,
}: {
  trigger: ReactNode;
  label: string;
  entries: MenuEntry[];
  align?: "start" | "end";
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  // placed against the window, so a scrolling list can't cut it off; opens upward near the bottom
  const [pos, setPos] = useState<React.CSSProperties>({});
  useDismiss(open, [root], () => setOpen(false));
  useLayoutEffect(() => {
    if (!open || !root.current || !list.current) return;
    const r = root.current.getBoundingClientRect();
    const h = list.current.offsetHeight;
    const top = r.bottom + 4 + h > innerHeight - 8 ? Math.max(8, r.top - 4 - h) : r.bottom + 4;
    setPos(align === "end" ? { top, right: innerWidth - r.right } : { top, left: r.left });
    list.current.querySelector<HTMLButtonElement>("[role=menuitem]:not(:disabled)")?.focus();
  }, [open, align]);
  const move = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = [
      ...(list.current?.querySelectorAll<HTMLButtonElement>("[role=menuitem]:not(:disabled)") ??
        []),
    ];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    items[(at + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
  };
  return (
    <div className={`menu-root ${className ?? ""}`} ref={root}>
      <button
        type="button"
        className="menu-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        title={label}
        onClick={() => setOpen((o) => !o)}
      >
        {trigger}
      </button>
      {open && (
        <div
          className="menu"
          role="menu"
          aria-label={label}
          ref={list}
          style={pos}
          onKeyDown={move}
        >
          {entries.map((e, i) =>
            e === "separator" ? (
              <div key={i} className="menu-sep" role="separator" />
            ) : (
              <button
                key={e.label}
                type="button"
                role="menuitem"
                className={e.danger ? "danger" : undefined}
                disabled={e.disabled}
                onClick={() => {
                  setOpen(false);
                  e.onSelect();
                }}
              >
                <span className="menu-icon">{e.icon && <e.icon {...ICON} aria-hidden />}</span>
                <span className="menu-label">{e.label}</span>
                {e.hint && <span className="menu-hint">{e.hint}</span>}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}

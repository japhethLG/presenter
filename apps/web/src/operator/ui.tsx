// Small building blocks shared by the operator window: buttons with icons,
// a dropdown menu, a popover, a toast and an empty state.
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";
import type { LucideIcon } from "lucide-react";

export const ICON = { size: 16, strokeWidth: 1.75 } as const;

/** How the platform writes the command key in a shortcut: ⌘S on a Mac, Ctrl+S elsewhere. */
export const MOD = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl+";

/** A square button showing only an icon; `label` is its accessible name and tooltip. */
export function IconButton({
  icon: Icon,
  label,
  className,
  ...rest
}: {
  icon: LucideIcon;
  label: string;
  ref?: React.Ref<HTMLButtonElement>;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={`icon-btn ${className ?? ""}`}
      aria-label={label}
      title={label}
      {...rest}
    >
      <Icon {...ICON} aria-hidden />
    </button>
  );
}

/** A keyboard key, as shown next to an action. */
export const Kbd = ({ children }: { children: ReactNode }) => <kbd className="kbd">{children}</kbd>;

/** Closes something when a click lands outside all of `refs`, or on Escape. */
function useDismiss(open: boolean, refs: React.RefObject<HTMLElement | null>[], close: () => void) {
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

/** What an empty list shows: what it is for, and how to fill it. */
export function Empty({
  icon: Icon,
  title,
  children,
}: {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <Icon size={20} strokeWidth={1.5} aria-hidden />
      <p className="empty-title">{title}</p>
      {children && <div className="empty-body">{children}</div>}
    </div>
  );
}

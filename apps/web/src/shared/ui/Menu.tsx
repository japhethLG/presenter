import {
  type HTMLAttributes,
  type ReactNode,
  type Ref,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { LucideIcon } from "lucide-react";
import { buttonVariants, BUTTON_BASE } from "./Button.tsx";
import { BG_CLEAR } from "./classes.ts";
import { cn } from "./cn.ts";
import { mergeRefs } from "./refs.ts";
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

/**
 * The trigger (the old `.menu-trigger`): a ghost icon button that stays lit while its menu is open.
 * Pressed while hovered it keeps the hover colour (its hover rule outranked `:active`).
 */
const TRIGGER = cn(
  buttonVariants({ variant: "ghost", size: "icon" }),
  "aria-expanded:text-fg aria-expanded:bg-surface-3 aria-expanded:bg-position-[initial]",
  // pressed while open: `button:active` beat the open rule, unless the pointer is on it (hover won)
  "aria-expanded:enabled:active:not-hover:bg-surface-4",
  "enabled:hover:active:bg-surface-3",
);

/**
 * An item (the old `.menu [role=menuitem]`, on top of the `button` rule). Under the pointer or
 * keyboard focus it turns accent; pressed meanwhile it stays so (the old rules outranked
 * `:active`). A danger item keeps its colour with keyboard focus (its rule came later) and, as a
 * `button.danger`, takes the live border colour under the pointer.
 */
const ITEM = cn(
  BUTTON_BASE,
  "group/item justify-start gap-2.5 w-full h-7.5 py-0 px-2 text-fg",
  BG_CLEAR,
  "border-0 border-none border-current",
  "enabled:hover:bg-accent-fill enabled:hover:text-white enabled:hover:[outline:none]",
  "enabled:hover:active:bg-accent-fill",
  "focus-visible:bg-accent-fill focus-visible:bg-position-[initial] focus-visible:text-white",
  "focus-visible:[outline:none]",
  "focus-visible:enabled:active:bg-accent-fill",
);
const DANGER_ITEM = "text-danger focus-visible:text-danger enabled:hover:border-live";

/** The white of an item's hint while the item is lit. */
const HINT_LIT =
  "group-enabled/item:group-hover/item:text-[rgb(255_255_255/0.75)] group-focus-visible/item:text-[rgb(255_255_255/0.75)]";

/**
 * A button that opens a list of actions. Arrow keys move through it; Escape closes it.
 * `className` is for the root (which keeps the `menu-root` class: a library rule finds it with
 * `:has(.menu-root)`), `triggerClassName` and `listClassName` for the button and the list.
 * Tests find the list by `data-slot="menu"`. Other props go on the root.
 */
export function Menu({
  trigger,
  label,
  entries,
  align = "start",
  className,
  triggerClassName,
  listClassName,
  ref: outer,
  ...rest
}: Omit<HTMLAttributes<HTMLDivElement>, "children"> & {
  ref?: Ref<HTMLDivElement>;
  trigger: ReactNode;
  label: string;
  entries: MenuEntry[];
  align?: "start" | "end";
  className?: string;
  triggerClassName?: string;
  listClassName?: string;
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
    <div className={cn("menu-root relative", className)} {...rest} ref={mergeRefs(root, outer)}>
      <button
        type="button"
        className={cn(TRIGGER, triggerClassName)}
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
          data-slot="menu"
          className={cn(
            "fixed z-20 min-w-50 p-1 bg-surface-2 rounded-md [box-shadow:var(--shadow)] flex flex-col",
            listClassName,
          )}
          role="menu"
          aria-label={label}
          ref={list}
          style={pos}
          onKeyDown={move}
        >
          {entries.map((e, i) =>
            e === "separator" ? (
              <div key={i} className="h-px my-1 mx-1.5 bg-line-strong" role="separator" />
            ) : (
              <button
                key={e.label}
                type="button"
                role="menuitem"
                className={cn(ITEM, e.danger && DANGER_ITEM)}
                disabled={e.disabled}
                onClick={() => {
                  setOpen(false);
                  e.onSelect();
                }}
              >
                <span className="w-4 flex text-inherit opacity-85">
                  {e.icon && <e.icon {...ICON} aria-hidden />}
                </span>
                <span className="flex-1 text-left">{e.label}</span>
                {e.hint && <span className={cn("text-fg-subtle text-xs", HINT_LIT)}>{e.hint}</span>}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}

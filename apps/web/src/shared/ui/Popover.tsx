import {
  type HTMLAttributes,
  type ReactNode,
  type Ref,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { cn } from "./cn.ts";
import { mergeRefs } from "./refs.ts";
import { useDismiss } from "./useDismiss.ts";

/**
 * A panel that drops down from the top bar; it closes on Escape or a click elsewhere
 * (the old `.popover`). Tests find it by `data-slot="popover"`. Other props go on its root.
 */
export function Popover({
  label,
  open,
  onClose,
  children,
  anchor,
  align = "end",
  className,
  style,
  ref: outer,
  ...rest
}: Omit<HTMLAttributes<HTMLDivElement>, "role" | "children"> & {
  ref?: Ref<HTMLDivElement>;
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
      data-slot="popover"
      className={cn(
        "fixed z-20 w-90 bg-surface-2 rounded-md [box-shadow:var(--shadow)]",
        className,
      )}
      {...rest}
      role="dialog"
      aria-label={label}
      ref={mergeRefs(ref, outer)}
      style={pos ? { ...style, ...pos } : style}
    >
      {children}
    </div>
  );
}

/**
 * A popover's content (the old `.popover-body`): a column of `<section>`s, each padded, with a
 * line between them; an `<h3>` in it is a section's small title. These reach any section and h3
 * inside, as the old descendant rules did; a feature changes them with the same variants
 * (`className="[&_section]:p-2"` replaces `[&_section]:p-3`).
 */
export function PopoverBody({
  className,
  ...rest
}: HTMLAttributes<HTMLDivElement> & { ref?: Ref<HTMLDivElement> }) {
  return (
    <div
      className={cn(
        "flex flex-col",
        "[&_section]:p-3 [&_section]:flex [&_section]:flex-col [&_section]:gap-2",
        "[&_section+section]:border-t [&_section+section]:border-t-line",
        "[&_h3]:text-sm [&_h3]:font-semibold [&_h3]:text-fg-muted",
        className,
      )}
      {...rest}
    />
  );
}

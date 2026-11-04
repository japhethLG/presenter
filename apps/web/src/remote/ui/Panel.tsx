import type { HTMLAttributes } from "react";
import { cn } from "./cn.ts";
import { TITLE } from "./text.ts";

/**
 * A panel: Live, Preview, the schedule, the library, a card. In a panel of a set height (a
 * laptop's columns) only its list gives way, and scrolls. A little tighter on a phone.
 * (data-slot="panel": SlideGrid keeps the slide shown in sight in it.)
 */
export const PANEL = [
  "flex flex-col gap-2.5 min-w-0 min-h-0 p-3 bg-surface-1 border border-line rounded-xl",
  "*:shrink-0 *:data-[slot=list]:flex-auto",
  "in-data-[layout=phone]:p-2.5",
];

export function Panel({ className, ...rest }: HTMLAttributes<HTMLElement>) {
  return <section data-slot="panel" className={cn(PANEL, className)} {...rest} />;
}

/** A panel's header: its badge, title and count on one line. */
export function PanelHead({ className, ...rest }: HTMLAttributes<HTMLElement>) {
  return <header className={cn("flex items-center gap-2 min-w-0 min-h-6", className)} {...rest} />;
}

/** A panel's title, cut short to fit its line. */
export function PanelTitle({ className, ...rest }: HTMLAttributes<HTMLSpanElement>) {
  return <span className={cn(TITLE, className)} {...rest} />;
}

/** A panel's list (the schedule, the library): it scrolls in the panel, but not on a phone, where the page does. */
export function List({ className, ...rest }: HTMLAttributes<HTMLUListElement>) {
  return (
    <ul
      data-slot="list"
      className={cn(
        "list-none -mx-1 my-0 p-0 flex flex-col min-h-0 overflow-y-auto overscroll-contain",
        "in-data-[layout=phone]:overflow-visible",
        className,
      )}
      {...rest}
    />
  );
}

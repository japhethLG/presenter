import type { FormHTMLAttributes, HTMLAttributes, Ref } from "react";
import { cn } from "./cn.ts";

type Props<A, E> = A & { ref?: Ref<E> };

/**
 * One of the window's panels (the old `.panel`): the panel surface, a column that clips what
 * doesn't fit. A `<section>`, or a `<form>` with `as="form"` (the editors). Tests find it by
 * `data-slot="panel"`.
 */
export function Panel({
  as,
  className,
  ...rest
}: { className?: string } & (
  | ({ as?: "section" } & Props<HTMLAttributes<HTMLElement>, HTMLElement>)
  | ({ as: "form" } & Props<FormHTMLAttributes<HTMLFormElement>, HTMLFormElement>)
)) {
  const Tag = as ?? "section";
  return (
    <Tag
      data-slot="panel"
      className={cn("bg-surface-1 flex flex-col min-w-0 min-h-0 overflow-hidden", className)}
      {...(rest as HTMLAttributes<HTMLElement>)}
    />
  );
}

/** A panel's header bar (`<header>`, the old `.panel-head`); tests find it by `data-slot="panel-head"`. */
export function PanelHead({ className, ...rest }: Props<HTMLAttributes<HTMLElement>, HTMLElement>) {
  return (
    <header
      data-slot="panel-head"
      className={cn(
        "h-head flex-none flex items-center gap-2 py-0 pr-1.5 pl-3",
        "border-b border-b-surface-0",
        className,
      )}
      {...rest}
    />
  );
}

/** A panel's title in its header (`<span>`): it takes the room left and ends in "…". */
export function PanelTitle({
  className,
  ...rest
}: Props<HTMLAttributes<HTMLSpanElement>, HTMLSpanElement>) {
  return (
    <span
      className={cn(
        "flex-1 min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-fg",
        className,
      )}
      {...rest}
    />
  );
}

/** A panel's footer line (`<footer>`): small, quiet text. */
export function PanelFoot({ className, ...rest }: Props<HTMLAttributes<HTMLElement>, HTMLElement>) {
  return (
    <footer
      className={cn(
        "flex-none py-1.5 px-3 border-t border-t-surface-0 text-fg-subtle text-xs",
        className,
      )}
      {...rest}
    />
  );
}

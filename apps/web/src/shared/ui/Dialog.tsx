import type { HTMLAttributes, Ref } from "react";
import { cn } from "./cn.ts";

type Props<E> = HTMLAttributes<E> & { ref?: Ref<E> };

/**
 * A modal dialog (the old `.modal-backdrop` and `.modal`): a backdrop over the window and, in its
 * middle, the dialog (`<div role="dialog">`). The props are the dialog's; `backdrop` takes the
 * backdrop's (its `className`, and `onMouseDown` to close on a click beside the dialog).
 * Its children are usually a DialogHeader, a body and a DialogFooter.
 */
export function Dialog({
  backdrop,
  className,
  ...rest
}: Props<HTMLDivElement> & { backdrop?: Props<HTMLDivElement> }) {
  const { className: backdropClassName, ...backdropRest } = backdrop ?? {};
  return (
    <div
      className={cn(
        "fixed inset-0 z-10 flex items-center justify-center bg-backdrop",
        backdropClassName,
      )}
      {...backdropRest}
    >
      <div
        className={cn(
          "w-[min(1100px,94vw)] max-h-[92vh] flex flex-col bg-surface-1 rounded-[8px]",
          "[box-shadow:var(--shadow)]",
          className,
        )}
        role="dialog"
        {...rest}
      />
    </div>
  );
}

const BAR = "flex-none flex items-center gap-2 py-2.5 pr-3 pl-4";

/** A dialog's top bar (`<header>`): its title, then its close button at the end. */
export function DialogHeader({ className, ...rest }: Props<HTMLElement>) {
  return <header className={cn(BAR, "border-b border-b-line", className)} {...rest} />;
}

/** A dialog's bottom bar (`<footer>`): its actions. */
export function DialogFooter({ className, ...rest }: Props<HTMLElement>) {
  return <footer className={cn(BAR, "border-t border-t-line", className)} {...rest} />;
}

/** A dialog's title (`<h2>`). */
export function DialogTitle({ className, ...rest }: Props<HTMLHeadingElement>) {
  return <h2 className={cn("text-lg font-semibold", className)} {...rest} />;
}

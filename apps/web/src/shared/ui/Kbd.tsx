import type { HTMLAttributes, Ref } from "react";
import { cn } from "./cn.ts";

/** How the platform writes the command key in a shortcut: ⌘S on a Mac, Ctrl+S elsewhere. */
export const MOD = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl+";

/**
 * White on a primary button: inside `<Button variant="primary">` (group/button), or `button.primary`.
 * The background is BG_CLEAR's (classes.ts).
 */
const ON_PRIMARY = [
  "group-data-[variant=primary]/button:bg-transparent",
  "group-data-[variant=primary]/button:bg-position-[0_0]",
  "group-data-[variant=primary]/button:border-[rgb(255_255_255/0.35)]",
  "group-data-[variant=primary]/button:text-[rgb(255_255_255/0.85)]",
  // transitional: the raw `<button className="primary">`s not yet moved to Button (Go live, the
  // editors' Save); removed when they are
  "[button.primary_&]:bg-transparent",
  "[button.primary_&]:bg-position-[0_0]",
  "[button.primary_&]:border-[rgb(255_255_255/0.35)]",
  "[button.primary_&]:text-[rgb(255_255_255/0.85)]",
].join(" ");

/** A keyboard key, as shown next to an action (the old `.kbd`). */
export function Kbd({
  className,
  ...rest
}: HTMLAttributes<HTMLElement> & { ref?: Ref<HTMLElement> }) {
  return (
    <kbd
      className={cn(
        "inline-flex items-center justify-center min-w-4.5 h-4.5 py-0 px-1 rounded-[3px]",
        "border border-line-strong bg-surface-1 text-fg-muted",
        // a whole `font` shorthand, at zero specificity so a feature's text utilities win
        "[:where(&)]:[font:500_var(--fs-xs)/1_system-ui,sans-serif]",
        ON_PRIMARY,
        className,
      )}
      {...rest}
    />
  );
}

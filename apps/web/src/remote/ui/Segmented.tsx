import type { HTMLAttributes } from "react";
import { Button, type ButtonProps } from "./Button.tsx";
import { cn } from "./cn.ts";

/** Tabs side by side in a well (role="tablist", from the caller): scrolls sideways if they don't fit. */
export function Segmented({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "flex gap-0.5 p-0.5 min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        "bg-surface-0 border border-line rounded-lg",
        className,
      )}
      {...rest}
    />
  );
}

/**
 * One of Segmented's tabs (role="tab" and aria-selected from the caller). `tight`: the library's
 * four, always in a narrow column, so tight enough to fit one; the others tighten on the narrowest
 * phones.
 */
export function Segment({ tight, className, ...rest }: ButtonProps & { tight?: boolean }) {
  return (
    <Button
      variant="bare"
      className={cn(
        "flex-[1_0_auto] min-h-8.5 px-3 rounded-md text-md text-fg-muted",
        "aria-selected:bg-surface-3 aria-selected:text-fg aria-selected:font-semibold",
        tight
          ? "flex-auto px-1.5 text-[12.5px]"
          : "narrower:flex-auto narrower:px-2 narrower:text-[12.5px]",
        className,
      )}
      {...rest}
    />
  );
}

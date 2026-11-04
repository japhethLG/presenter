import { cva, type VariantProps } from "class-variance-authority";
import type { HTMLAttributes } from "react";
import { cn } from "./cn.ts";

/** A small label in capitals: a panel's name, Live (with a dot), an alert that's on. */
const badgeVariants = cva(
  [
    "flex-none inline-flex items-center gap-1.25 h-5 px-1.75 rounded-sm",
    "text-xs font-bold tracking-[0.06em] uppercase text-fg-muted bg-surface-3",
  ],
  {
    variants: {
      tone: {
        default: "",
        live: [
          "text-live bg-live-soft",
          "before:content-[''] before:size-1.5 before:rounded-[50%] before:bg-live",
        ],
        on: "text-ok bg-[rgb(52_195_122/0.14)]",
      },
    },
    defaultVariants: { tone: "default" },
  },
);

export function Badge({
  tone,
  className,
  ...rest
}: HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone }), className)} {...rest} />;
}

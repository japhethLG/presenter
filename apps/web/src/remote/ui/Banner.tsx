import { cva, type VariantProps } from "class-variance-authority";
import type { HTMLAttributes } from "react";
import { cn } from "./cn.ts";

/** A line under the top bar: connecting, not connected (`warn`), not let in (`bad`). */
const bannerVariants = cva(
  [
    "mt-gutter mr-edge-r mb-0 ml-edge-l px-3 py-2.5 rounded-lg bg-surface-1 border border-line",
    "flex items-center gap-2.5 flex-wrap",
  ],
  {
    variants: {
      tone: {
        default: "",
        warn: "border-[rgb(232_163_61/0.4)] text-warn",
        bad: "border-[rgb(244_90_78/0.4)] text-live",
      },
    },
    defaultVariants: { tone: "default" },
  },
);

export function Banner({
  tone,
  className,
  ...rest
}: HTMLAttributes<HTMLParagraphElement> & VariantProps<typeof bannerVariants>) {
  return <p className={cn(bannerVariants({ tone }), className)} {...rest} />;
}

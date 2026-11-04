import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes, Ref } from "react";
import { cn } from "./cn.ts";

/**
 * The remote's button: for a finger (40 px high, 14 px across), the surface of bars, a strong
 * border; lighter under the pointer and darker pressed. `primary` is a panel's one main action;
 * `bare` has no background or border (tabs, rows, links), though the pointer and a press still
 * show; `icon` is 40 px square.
 */
export const buttonVariants = cva(
  [
    "inline-flex items-center justify-center gap-1.5 min-h-10 px-3.5 py-0 rounded-lg",
    "border border-line-strong bg-surface-2 cursor-pointer whitespace-nowrap",
    "touch-manipulation [-webkit-tap-highlight-color:transparent]",
    "[transition:background_0.12s,border-color_0.12s]",
    "hover:not-disabled:bg-surface-3 active:not-disabled:bg-surface-4",
    "disabled:opacity-40 disabled:cursor-default",
  ],
  {
    variants: {
      variant: {
        default: "",
        // pressed under the pointer, it stays the pointer's colour
        primary: [
          "bg-accent-fill border-accent-fill text-white font-semibold",
          "hover:not-disabled:bg-accent-hover hover:active:not-disabled:bg-accent-hover",
        ],
        bare: "bg-transparent border-0 border-none border-current",
      },
      size: {
        default: "",
        icon: "w-10 p-0 flex-none",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonVariants> & { ref?: Ref<HTMLButtonElement> };

export function Button({ variant, size, className, type = "button", ...rest }: ButtonProps) {
  return (
    <button type={type} className={cn(buttonVariants({ variant, size }), className)} {...rest} />
  );
}

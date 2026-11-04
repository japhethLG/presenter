import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes, Ref } from "react";
import { cn } from "./cn.ts";

/**
 * The app's button: a control's height, the surface of bars and fields, a strong border.
 * `primary` is the one main action of a dialog or panel; `danger` deletes; `ghost` is a
 * borderless one for toolbars and rows (as IconButton is).
 */
export const buttonVariants = cva(
  [
    "inline-flex items-center justify-center gap-1.5 h-control px-2.5 rounded-sm",
    "border border-line-strong bg-surface-2 text-fg text-md whitespace-nowrap cursor-pointer",
    "transition-[background,border-color,color]",
    "enabled:hover:bg-surface-3 enabled:active:bg-surface-4 disabled:opacity-40 disabled:cursor-default",
    "[&_svg]:flex-none",
  ],
  {
    variants: {
      variant: {
        default: "",
        primary:
          "bg-accent-fill border-accent-fill text-white font-medium enabled:hover:bg-accent-hover",
        danger: "text-danger enabled:hover:bg-live-soft enabled:hover:border-live",
        ghost: "bg-transparent border-transparent text-fg-muted enabled:hover:text-fg",
      },
      size: {
        default: "",
        icon: "w-control px-0",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonVariants> & { ref?: Ref<HTMLButtonElement> };

export function Button({ variant, size, className, ...rest }: ButtonProps) {
  return <button className={cn(buttonVariants({ variant, size }), className)} {...rest} />;
}

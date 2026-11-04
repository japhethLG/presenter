import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes, Ref } from "react";
import { BG_CLEAR, FONT_INHERIT } from "./classes.ts";
import { cn } from "./cn.ts";

/**
 * What every button of the operator window has: the old `button` rule. Menu items and the
 * toast's close button start from it too, as they did from the element rule.
 */
export const BUTTON_BASE = [
  "inline-flex items-center justify-center gap-1.5 h-control py-0 px-2.5 rounded-sm",
  "bg-surface-2 text-fg border border-line-strong",
  FONT_INHERIT,
  "text-md whitespace-nowrap cursor-pointer",
  "[transition:background_var(--ease),border-color_var(--ease),color_var(--ease)]",
  // the old `background:` shorthand: the colour, and the position back to its initial value
  "enabled:hover:bg-surface-3 enabled:hover:bg-position-[initial]",
  "enabled:active:bg-surface-4 enabled:active:bg-position-[initial]",
  "disabled:opacity-40 disabled:cursor-default",
  "[&_svg]:flex-none",
].join(" ");

const variants = cva(BUTTON_BASE, {
  variants: {
    variant: {
      default: "",
      // pressed while hovered, it keeps its hover colour (the old hover rule outranked :active)
      primary: [
        "bg-accent-fill border-accent-fill text-white font-medium",
        "enabled:hover:bg-accent-hover enabled:hover:active:bg-accent-hover",
      ].join(" "),
      danger:
        "text-danger enabled:hover:bg-live-soft enabled:hover:border-live enabled:hover:active:bg-live-soft",
      ghost: `${BG_CLEAR} border-transparent text-fg-muted enabled:hover:text-fg`,
    },
    size: {
      default: "",
      icon: "w-control p-0",
    },
  },
  defaultVariants: { variant: "default", size: "default" },
});

/**
 * The classes of a button, merged (a variant's classes replace the base's they conflict with).
 * For an element that looks like a button but can't be the component.
 */
export const buttonVariants = (props?: VariantProps<typeof variants>) => cn(variants(props));

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof variants> & { ref?: Ref<HTMLButtonElement> };

/**
 * The app's button: a control's height, the surface of bars and fields, a strong border.
 * `primary` is the one main action of a dialog or panel; `danger` deletes; `ghost` is a
 * borderless one for toolbars and rows (`size="icon"` makes it square, as IconButton is).
 * It is `group/button` with `data-variant`, so what is inside (a Kbd) can follow its variant.
 */
export function Button({ variant, size, className, ...rest }: ButtonProps) {
  return (
    <button
      className={cn(variants({ variant, size }), "group/button", className)}
      data-variant={variant ?? undefined}
      {...rest}
    />
  );
}

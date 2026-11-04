import type { HTMLAttributes, Ref } from "react";
import { TEXT } from "./classes.ts";
import { cn } from "./cn.ts";

/** Takes the room left in a row, pushing what follows to the end (`<span>`, the old `.spacer`). */
export function Spacer({
  className,
  ...rest
}: HTMLAttributes<HTMLSpanElement> & { ref?: Ref<HTMLSpanElement> }) {
  return <span className={cn("flex-1", className)} {...rest} />;
}

/**
 * A small uppercase label over a group (the old `.eyebrow`): a `<span>`, or the heading it is
 * with `as="h3"` / `as="h4"`. Tests find it by `data-slot="eyebrow"`. For the look alone on
 * another element, `TEXT.eyebrow`.
 */
export function Eyebrow({
  as: Tag = "span",
  className,
  ...rest
}: { as?: "span" | "h3" | "h4" } & HTMLAttributes<HTMLElement> & { ref?: Ref<HTMLElement> }) {
  return (
    <Tag
      data-slot="eyebrow"
      className={cn(TEXT.eyebrow, className)}
      {...(rest as HTMLAttributes<HTMLHeadingElement>)}
    />
  );
}

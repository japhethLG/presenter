import type { LucideIcon } from "lucide-react";
import type { HTMLAttributes, ReactNode, Ref } from "react";
import { cn } from "./cn.ts";

/**
 * What an empty list shows: what it is for, and how to fill it. Its root is
 * `data-slot="empty-state"`: the schedule's list finds it as its next sibling.
 */
export function Empty({
  icon: Icon,
  title,
  children,
  className,
  ...rest
}: {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
  ref?: Ref<HTMLDivElement>;
} & Omit<HTMLAttributes<HTMLDivElement>, "title">) {
  return (
    <div
      data-slot="empty-state"
      className={cn(
        "flex flex-col items-center text-center gap-1.5 py-8 px-5 text-fg-subtle",
        className,
      )}
      {...rest}
    >
      <Icon size={20} strokeWidth={1.5} aria-hidden />
      <p className="text-fg-muted font-medium">{title}</p>
      {children && (
        <div className="text-sm max-w-[32ch] flex flex-col items-center gap-3">{children}</div>
      )}
    </div>
  );
}

/** The buttons under an empty state's text, in a row (`<span>`, the old `.empty-actions`). */
export function EmptyActions({
  className,
  ...rest
}: HTMLAttributes<HTMLSpanElement> & { ref?: Ref<HTMLSpanElement> }) {
  return <span className={cn("flex gap-2", className)} {...rest} />;
}

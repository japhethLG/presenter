import type { LucideIcon } from "lucide-react";
import { Button, type ButtonProps } from "./Button.tsx";
import { ICON } from "./icon.ts";

/**
 * A square button showing only an icon (the old `.icon-btn`): a ghost Button of the icon size.
 * `label` is its accessible name and tooltip.
 */
export function IconButton({
  icon: Icon,
  label,
  className,
  ...rest
}: { icon: LucideIcon; label: string } & Omit<ButtonProps, "variant" | "size">) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={className}
      aria-label={label}
      title={label}
      {...rest}
    >
      <Icon {...ICON} aria-hidden />
    </Button>
  );
}

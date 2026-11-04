import type { ButtonHTMLAttributes } from "react";
import type { LucideIcon } from "lucide-react";
import { ICON } from "./icon.ts";

/** A square button showing only an icon; `label` is its accessible name and tooltip. */
export function IconButton({
  icon: Icon,
  label,
  className,
  ...rest
}: {
  icon: LucideIcon;
  label: string;
  ref?: React.Ref<HTMLButtonElement>;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={`icon-btn ${className ?? ""}`}
      aria-label={label}
      title={label}
      {...rest}
    >
      <Icon {...ICON} aria-hidden />
    </button>
  );
}

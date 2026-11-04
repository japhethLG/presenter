import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

/** What an empty list shows: what it is for, and how to fill it. */
export function Empty({
  icon: Icon,
  title,
  children,
}: {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <Icon size={20} strokeWidth={1.5} aria-hidden />
      <p className="empty-title">{title}</p>
      {children && <div className="empty-body">{children}</div>}
    </div>
  );
}

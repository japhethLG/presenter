import type { ReactNode } from "react";
import { Ellipsis } from "lucide-react";
import { ICON, Menu, type MenuEntry } from "../../shared/ui/index.ts";

export const CARD_W = 168;

/** A thumbnail with a title under it, for the media, presentation and theme grids. */
export function Card({
  testId,
  thumb,
  title,
  meta,
  badge,
  actions,
  selected,
  ...rest
}: {
  testId: string;
  thumb: ReactNode;
  title: string;
  meta?: ReactNode;
  badge?: ReactNode;
  actions?: ReactNode;
  selected?: boolean;
} & React.LiHTMLAttributes<HTMLLIElement> & { [data: `data-${string}`]: unknown }) {
  return (
    <li className="card" data-testid={testId} aria-selected={selected} {...rest}>
      <div className="card-thumb">
        {thumb}
        {badge && <span className="card-badge">{badge}</span>}
        {actions && <div className="card-actions">{actions}</div>}
      </div>
      <div className="card-text">
        <span className="card-title" title={title}>
          {title}
        </span>
        {meta && <span className="card-meta">{meta}</span>}
      </div>
    </li>
  );
}

/** A card's menu, kept from starting the card's own click and double-click. */
export function CardMenu({ label, entries }: { label: string; entries: MenuEntry[] }) {
  return (
    <span onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      <Menu
        label={label}
        className="card-menu"
        align="end"
        trigger={<Ellipsis {...ICON} aria-hidden />}
        entries={entries}
      />
    </span>
  );
}

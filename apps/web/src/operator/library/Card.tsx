import type { ReactNode } from "react";
import { Ellipsis } from "lucide-react";
import { cn, ICON, Menu, type MenuEntry } from "../../shared/ui/index.ts";

export const CARD_W = 168;

/**
 * A button over a card's thumbnail (its IconButton `className`, its Menu's `triggerClassName`): a
 * dark bubble, surface-4 under the pointer and pressed. A menu's stays the bubble while open (the
 * old card rule came after the trigger's open rule), and takes text-1 under the pointer as before.
 */
export const CARD_ACTION = cn(
  "w-6 h-6 border border-[rgb(255_255_255/0.12)] text-[#ebecee] [backdrop-filter:none]",
  "bg-[rgb(18_19_22/0.88)] bg-position-[initial]",
  "enabled:hover:bg-surface-4 enabled:hover:active:bg-surface-4",
  "aria-expanded:bg-[rgb(18_19_22/0.88)] aria-expanded:text-[#ebecee]",
);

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
    <li
      className="group/card w-42 cursor-pointer select-none [&[draggable]]:cursor-grab"
      data-testid={testId}
      aria-selected={selected}
      {...rest}
    >
      <div
        className={cn(
          "relative rounded-sm overflow-hidden [transition:box-shadow_var(--ease)]",
          "[box-shadow:0_0_0_1px_var(--border-strong)]",
          "group-hover/card:[box-shadow:0_0_0_1px_var(--hover-ring)]",
          // selected wins over the pointer (its rule came later)
          "group-aria-selected/card:[box-shadow:0_0_0_2px_var(--accent)]",
          "group-aria-selected/card:group-hover/card:[box-shadow:0_0_0_2px_var(--accent)]",
        )}
      >
        {thumb}
        {badge && (
          <span className="absolute left-1.5 top-1.5 py-px px-1.5 rounded-[3px] bg-[rgb(0_0_0/0.72)] text-[#ebecee] text-xs font-semibold">
            {badge}
          </span>
        )}
        {actions && (
          <div
            className={cn(
              "absolute right-1.5 top-1.5 flex gap-1 opacity-0 [transition:opacity_var(--ease)]",
              "group-hover/card:opacity-100 group-focus-within/card:opacity-100",
              "has-[[aria-expanded=true]]:opacity-100",
            )}
          >
            {actions}
          </div>
        )}
      </div>
      <div className="flex flex-col pt-1.5 px-0.5 pb-0 min-w-0">
        <span
          data-slot="card-title"
          className="overflow-hidden text-ellipsis whitespace-nowrap text-sm text-fg"
          title={title}
        >
          {title}
        </span>
        {meta && (
          <span className="inline-flex items-center gap-1 text-xs text-fg-subtle group-aria-selected/card:text-accent">
            {meta}
          </span>
        )}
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
        align="end"
        trigger={<Ellipsis {...ICON} aria-hidden />}
        entries={entries}
        triggerClassName={CARD_ACTION}
      />
    </span>
  );
}

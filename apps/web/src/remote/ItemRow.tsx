import {
  BookOpen,
  Film,
  ImageIcon,
  Layers,
  type LucideIcon,
  MonitorPlay,
  Music,
  Play,
  Presentation,
} from "lucide-react";
import type { ReactNode } from "react";
import { ICON } from "./parts.ts";
import { Badge } from "./ui/Badge.tsx";
import { Button } from "./ui/Button.tsx";

/**
 * A row: a line between it and the one before; in Preview, the whole row in the accent (and no
 * line at its top or bottom); live, a red mark at its start. (Rows are always a list's first
 * children, so "not the first" is "after a row".)
 */
const ROW = [
  "relative flex items-center gap-1 rounded-lg",
  "not-first:before:content-[''] not-first:before:absolute not-first:before:top-0 not-first:before:left-2 not-first:before:right-2",
  "not-first:before:border-t not-first:before:border-t-line",
  "data-preview:bg-accent-soft not-first:data-preview:before:border-transparent [[data-preview]+&]:before:border-transparent",
  "data-live:after:content-[''] data-live:after:absolute data-live:after:left-0 data-live:after:top-2 data-live:after:bottom-2",
  "data-live:after:w-0.75 data-live:after:rounded-[2px] data-live:after:bg-live-fill",
  "not-data-preview:hover:bg-surface-2",
].join(" ");

const TYPE_ICON: Record<string, LucideIcon> = {
  song: Music,
  scripture: BookOpen,
  presentation: Presentation,
  embed: MonitorPlay,
};
export const typeIcon = (type: string, path?: string): LucideIcon =>
  type === "media"
    ? /\.(mp4|mov|webm|m4v)$/i.test(path ?? "")
      ? Film
      : ImageIcon
    : (TYPE_ICON[type] ?? Layers);

/** A row of the schedule or the library: a tap previews it; its play button takes it live. */
export function ItemRow({
  icon: Icon,
  title,
  detail,
  live,
  previewing,
  onPreview,
  onLive,
}: {
  icon: LucideIcon;
  title: string;
  detail?: ReactNode;
  live?: boolean;
  previewing?: boolean;
  onPreview(): void;
  onLive(): void;
}) {
  return (
    <li className={ROW} data-live={live || undefined} data-preview={previewing || undefined}>
      <Button
        variant="bare"
        type="button"
        className={[
          "flex-1 min-w-0 min-h-13 justify-start gap-2.5 px-2 py-1.5 rounded-lg text-left whitespace-normal",
          // the row shows the pointer, not the button (but a press does)
          "hover:not-disabled:bg-transparent hover:active:not-disabled:bg-transparent",
        ].join(" ")}
        aria-current={previewing || undefined}
        onClick={onPreview}
      >
        <Icon {...ICON} size={16} className="flex-none text-fg-subtle" />
        <span className="flex-1 min-w-0 flex flex-col gap-px">
          <span className="truncate">{title}</span>
          {detail && <span className="text-sm text-fg-muted line-clamp-2">{detail}</span>}
        </span>
        {live && <Badge tone="live">Live</Badge>}
      </Button>
      {/* (40 px wide: button.icon won over .item-live's width) */}
      <Button
        size="icon"
        type="button"
        className="min-h-tap bg-transparent border-transparent text-fg-muted hover:text-fg"
        aria-label={`Take ${title} live`}
        title="Take it live"
        onClick={onLive}
      >
        <Play {...ICON} size={16} />
      </Button>
    </li>
  );
}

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
    <li className={`item${live ? " is-live" : ""}${previewing ? " is-preview" : ""}`}>
      <button
        type="button"
        className="item-main"
        aria-current={previewing || undefined}
        onClick={onPreview}
      >
        <Icon {...ICON} size={16} className="item-icon" />
        <span className="item-text">
          <span className="item-title">{title}</span>
          {detail && <span className="item-detail">{detail}</span>}
        </span>
        {live && <span className="badge live-badge">Live</span>}
      </button>
      <button
        type="button"
        className="icon item-live"
        aria-label={`Take ${title} live`}
        title="Take it live"
        onClick={onLive}
      >
        <Play {...ICON} size={16} />
      </button>
    </li>
  );
}

import { useRef, useState } from "react";
import {
  FileDown,
  FileText,
  ExternalLink,
  Link2,
  Film,
  ImageIcon,
  Palette,
  Plus,
  Sparkles,
  Star,
  Trash2,
  Upload,
} from "lucide-react";
import { embedSlide, mediaSlide } from "@ewport/core";
import { openLink } from "../../shared/platform/platform.ts";
import { LinkDialog } from "../documents/LinkDialog.tsx";
import { SlideView } from "../../shared/slides/SlideView.tsx";
import { startDrag } from "../state/drag.ts";
import {
  BG_CLEAR,
  Button,
  cn,
  Empty,
  EmptyActions,
  ICON,
  IconButton,
  Input,
  type MenuEntry,
  Spacer,
  TEXT,
} from "../../shared/ui/index.ts";
import type { NewItem, LibraryProps } from "./types.ts";
import { Card, CARD_ACTION, CARD_W, CardMenu } from "./Card.tsx";
import { BODY, CARD_GRID, TOOLBAR } from "./classes.ts";

const fileName = (path: string) => path.split("/").pop() ?? path;
const mediaItem = (path: string): NewItem => ({ type: "media", path, title: fileName(path) });
const isVideo = (path: string) => /\.(mp4|mov|webm|m4v)$/i.test(path);

/** What the media tab and the theme editor's picker take: the pictures and videos browsers show. */
export const MEDIA_ACCEPT = ".jpg,.jpeg,.png,.gif,.bmp,.svg,.webp,.avif,.mp4,.m4v,.mov,.webm";
/** A drag carrying files from the computer (not something dragged inside the app). */
export const hasFiles = (e: React.DragEvent) => e.dataTransfer.types.includes("Files");

/**
 * Show all, pictures, videos…: buttons in a well, the chosen one raised. Chosen, it stays so under
 * the pointer (its rule came after `button:hover`, at the same specificity).
 */
const SEGMENT = cn(
  "h-5.5 border-0 border-none border-current text-fg-muted text-sm",
  BG_CLEAR,
  "aria-checked:bg-surface-4 aria-checked:bg-position-[initial] aria-checked:text-fg",
  "aria-checked:enabled:hover:bg-surface-4",
);

export function Media({
  media,
  links,
  linkItem,
  settings,
  onPreview,
  onAdd,
  onSetLogo,
  onUploadMedia,
  onDeleteMedia,
  onNewThemeWith,
  onDownloadLink,
  onAddLink,
  onDeleteLink,
  files,
  onDownloadFile,
  onImportFile,
  onDeleteFile,
  onAiFromFile,
}: LibraryProps) {
  const [filter, setFilter] = useState<"all" | "pictures" | "videos" | "links" | "documents">(
    "all",
  );
  const [dropping, setDropping] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const shown =
    filter === "links" || filter === "documents"
      ? []
      : media.filter((m) => filter === "all" || (filter === "videos") === isVideo(m));
  const shownLinks = filter === "all" || filter === "links" ? links : [];
  const shownFiles = filter === "all" || filter === "documents" ? files : [];
  const addLink = (
    <Button type="button" onClick={() => setLinkOpen(true)}>
      <Link2 {...ICON} aria-hidden /> Add a link…
    </Button>
  );
  const linkDialog = linkOpen && (
    <LinkDialog
      onDownload={onDownloadLink}
      onAdd={async (url, title, schedule) => {
        const link = await onAddLink(url, title);
        if (link && schedule) onAdd(linkItem(link));
      }}
      onClose={() => setLinkOpen(false)}
    />
  );
  const add = (
    <>
      <Button
        type="button"
        variant={media.length ? undefined : "primary"}
        onClick={() => input.current?.click()}
      >
        <Upload {...ICON} aria-hidden /> Add pictures and videos…
      </Button>
      <Input
        ref={input}
        type="file"
        multiple
        hidden
        aria-label="Add pictures and videos"
        accept={MEDIA_ACCEPT}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          if (files.length) void onUploadMedia(files);
        }}
      />
    </>
  );
  return (
    <div
      className={cn(
        "flex-1 min-h-0 flex flex-col relative",
        // files dragged over it: a dashed accent frame
        "data-dropping:after:content-[''] data-dropping:after:absolute data-dropping:after:inset-1",
        "data-dropping:after:border-2 data-dropping:after:border-dashed data-dropping:after:border-accent",
        "data-dropping:after:rounded-md data-dropping:after:bg-accent-soft data-dropping:after:pointer-events-none",
      )}
      data-dropping={dropping || undefined}
      onDragOver={(e) => {
        if (hasFiles(e)) {
          e.preventDefault();
          setDropping(true);
        }
      }}
      onDragLeave={(e) =>
        !e.currentTarget.contains(e.relatedTarget as Node | null) && setDropping(false)
      }
      onDrop={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        setDropping(false);
        void onUploadMedia([...e.dataTransfer.files]);
      }}
    >
      {linkDialog}
      {!media.length && !links.length && !files.length ? (
        <Empty icon={ImageIcon} title="No pictures or videos yet">
          Add pictures and videos to show them, or to use them as theme backgrounds. You can also
          drop files here, or add a link to a video on YouTube, Facebook or Vimeo.
          <EmptyActions>
            {add}
            {addLink}
          </EmptyActions>
        </Empty>
      ) : (
        <>
          <div data-slot="library-toolbar" className={TOOLBAR}>
            <div
              className="flex p-0.5 gap-0.5 rounded-sm bg-field border border-line-strong"
              role="radiogroup"
              aria-label="Show"
            >
              {(
                [
                  "all",
                  "pictures",
                  "videos",
                  "links",
                  ...(files.length ? (["documents"] as const) : []),
                ] as const
              ).map((f) => (
                <Button
                  key={f}
                  type="button"
                  role="radio"
                  className={SEGMENT}
                  aria-checked={filter === f}
                  onClick={() => setFilter(f)}
                >
                  {f[0]!.toUpperCase() + f.slice(1)}
                </Button>
              ))}
            </div>
            <Spacer />
            <span className={TEXT.muted}>
              Double-click to add to the schedule, or drop files here
            </span>
            {add}
            {addLink}
          </div>
          <div className={BODY}>
            <ul className={CARD_GRID}>
              {shown.map((path) => (
                <Card
                  key={path}
                  testId="media-item"
                  title={fileName(path)}
                  meta={
                    isVideo(path) ? (
                      <>
                        <Film size={12} aria-hidden /> Video
                      </>
                    ) : (
                      <>
                        <ImageIcon size={12} aria-hidden /> Picture
                      </>
                    )
                  }
                  badge={settings.logo === path ? "Logo" : undefined}
                  thumb={<SlideView slide={mediaSlide(path)} theme={null} width={CARD_W} still />}
                  actions={
                    <>
                      <IconButton
                        icon={Plus}
                        label="Add to schedule"
                        className={CARD_ACTION}
                        onClick={(e) => {
                          e.stopPropagation();
                          onAdd(mediaItem(path));
                        }}
                      />
                      <CardMenu
                        label={`Actions for ${fileName(path)}`}
                        entries={[
                          ...(onSetLogo
                            ? [
                                {
                                  label: "Set as logo",
                                  icon: Star,
                                  disabled: settings.logo === path,
                                  onSelect: () => onSetLogo(path),
                                } satisfies MenuEntry,
                              ]
                            : []),
                          {
                            label: "New song theme with it",
                            icon: Palette,
                            onSelect: () => onNewThemeWith("song", path),
                          },
                          {
                            label: "New scripture theme with it",
                            icon: Palette,
                            onSelect: () => onNewThemeWith("scripture", path),
                          },
                          "separator",
                          {
                            label: "Delete",
                            icon: Trash2,
                            danger: true,
                            onSelect: () => onDeleteMedia(path),
                          },
                        ]}
                      />
                    </>
                  }
                  draggable
                  onDragStart={(e) => startDrag(e, { kind: "new", item: mediaItem(path) })}
                  onClick={() => onPreview(mediaItem(path))}
                  onDoubleClick={() => onAdd(mediaItem(path))}
                />
              ))}
              {shownLinks.map((l) => (
                <Card
                  key={l.path}
                  testId="link-item"
                  title={l.title ?? l.site ?? ""}
                  meta={
                    <>
                      <Link2 size={12} aria-hidden /> {l.site}
                    </>
                  }
                  thumb={
                    <SlideView
                      slide={embedSlide(l.url!, l.title ?? "", l.thumbnail)}
                      theme={null}
                      width={CARD_W}
                      still
                    />
                  }
                  actions={
                    <>
                      <IconButton
                        icon={Plus}
                        label="Add to schedule"
                        className={CARD_ACTION}
                        onClick={(e) => {
                          e.stopPropagation();
                          onAdd(linkItem(l));
                        }}
                      />
                      <CardMenu
                        label={`Actions for ${l.title}`}
                        entries={[
                          {
                            label: "Open in the browser",
                            icon: ExternalLink,
                            onSelect: () => openLink(l.url!),
                          },
                          "separator",
                          {
                            label: "Delete",
                            icon: Trash2,
                            danger: true,
                            onSelect: () => onDeleteLink(l),
                          },
                        ]}
                      />
                    </>
                  }
                  onClick={() => onPreview(linkItem(l))}
                  onDoubleClick={() => onAdd(linkItem(l))}
                />
              ))}
              {shownFiles.map((f) => (
                <Card
                  key={f.path}
                  testId="file-item"
                  title={fileName(f.path)}
                  meta={
                    <>
                      <FileText size={12} aria-hidden /> Document
                    </>
                  }
                  thumb={
                    <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 bg-surface-2 text-fg-muted">
                      <FileText size={28} aria-hidden />
                      <span className="text-xs font-semibold tracking-[0.04em]">
                        {f.path.split(".").pop()!.toUpperCase()}
                      </span>
                    </div>
                  }
                  actions={
                    <CardMenu
                      label={`Actions for ${fileName(f.path)}`}
                      entries={[
                        {
                          label: "Import it again…",
                          icon: Upload,
                          onSelect: () => onImportFile(f.path),
                        },
                        ...(/\.(docx|pdf)$/i.test(f.path)
                          ? [
                              {
                                label: "Slides and verses from it (AI)…",
                                icon: Sparkles,
                                onSelect: () => onAiFromFile(f.path),
                              },
                            ]
                          : []),
                        {
                          label: "Download",
                          icon: FileDown,
                          onSelect: () => onDownloadFile(f.path),
                        },
                        "separator",
                        {
                          label: "Delete",
                          icon: Trash2,
                          danger: true,
                          onSelect: () => onDeleteFile(f.path),
                        },
                      ]}
                    />
                  }
                  onDoubleClick={() => onImportFile(f.path)}
                />
              ))}
            </ul>
          </div>
        </>
      )}
    </div>
  );
}

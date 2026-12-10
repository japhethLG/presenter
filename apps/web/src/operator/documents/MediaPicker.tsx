// Picks a picture or video from the library, or adds one from the computer:
// for a theme's background and for the logo.
import { useRef, useState } from "react";
import { Upload } from "lucide-react";
import { mediaSlide } from "@presenter/core";
import { SlideView } from "../../shared/slides/SlideView.tsx";
import { BG_CLEAR, Button, cn, ICON, Input } from "../../shared/ui/index.ts";

/**
 * A library file to pick: its picture over its name, with no button look of its own. Its old rule
 * kept it clear under the pointer, pressed there too; pressed without it (from the keyboard), the
 * `button` rule's pressed colour still showed.
 */
const OPTION = cn(
  "h-auto flex-col items-stretch gap-1 p-0 border-0 border-none border-current",
  BG_CLEAR,
  "enabled:hover:bg-transparent enabled:hover:bg-position-[0_0]",
  "enabled:hover:active:bg-transparent enabled:hover:active:bg-position-[0_0]",
  "[&>:first-child]:rounded-sm [&>:first-child]:overflow-hidden",
  "[&>:first-child]:[box-shadow:0_0_0_1px_var(--border-strong)]",
  "aria-pressed:[&>:first-child]:[box-shadow:0_0_0_2px_var(--accent)]",
);

const ACCEPT = {
  image: ".jpg,.jpeg,.png,.gif,.bmp,.svg,.webp,.avif",
  video: ".mp4,.m4v,.mov,.webm",
};
const nameOf = (path: string) => path.split("/").pop() ?? path;

export function MediaPicker({
  kind,
  value,
  media,
  onChange,
  onUpload,
  label,
  extra,
}: {
  kind: "image" | "video";
  /** The chosen path; empty when none is. */
  value: string;
  /** Library media paths (Images/…, Videos/…). */
  media: string[];
  onChange(path: string): void;
  /** Adds files to the library; resolves to their paths. */
  onUpload(files: File[]): Promise<string[]>;
  /** What the picked file is for, in the upload button's name: "a background picture", "a logo". */
  label: string;
  /** More buttons after the picker's own. */
  extra?: React.ReactNode;
}) {
  const folder = kind === "image" ? "Images/" : "Videos/";
  const noun = kind === "image" ? "picture" : "video";
  const files = media.filter((m) => m.startsWith(folder));
  const [open, setOpen] = useState(!value);
  const input = useRef<HTMLInputElement>(null);
  const missing = Boolean(value) && !media.includes(value);
  return (
    <div className="flex flex-col gap-2">
      <div data-slot="bg-file-current" className="flex flex-wrap items-center gap-2 min-w-0">
        <div className="flex-none w-20 h-[45px] rounded-sm overflow-hidden bg-surface-0 [box-shadow:0_0_0_1px_var(--border-strong)]">
          {value && !missing && (
            <SlideView slide={mediaSlide(value)} theme={null} width={80} still />
          )}
        </div>
        <span
          className="flex-[1_1_96px] min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-fg-muted text-sm"
          data-testid="picked-file"
        >
          {!value ? `No ${noun} chosen` : missing ? `${nameOf(value)} (missing)` : nameOf(value)}
        </span>
        {files.length > 0 && (
          <Button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            Choose…
          </Button>
        )}
        <Button type="button" onClick={() => input.current?.click()}>
          <Upload {...ICON} aria-hidden /> Add {noun}…
        </Button>
        {extra}
        <Input
          ref={input}
          type="file"
          hidden
          aria-label={`Add ${label}`}
          accept={ACCEPT[kind]}
          onChange={async (e) => {
            const chosen = [...(e.target.files ?? [])];
            e.target.value = "";
            const path = (await onUpload(chosen)).find((p) => p.startsWith(folder));
            if (path) {
              onChange(path);
              setOpen(false);
            }
          }}
        />
      </div>
      {open && files.length > 0 && (
        <div
          className="grid grid-cols-[repeat(auto-fill,96px)] gap-2 max-h-[220px] overflow-auto p-0.5"
          role="group"
          aria-label={`Library ${noun}s`}
        >
          {files.map((f) => (
            <Button
              key={f}
              type="button"
              className={OPTION}
              aria-pressed={f === value}
              title={nameOf(f)}
              onClick={() => {
                onChange(f);
                setOpen(false);
              }}
            >
              <SlideView slide={mediaSlide(f)} theme={null} width={96} still />
              <span className="overflow-hidden text-ellipsis whitespace-nowrap text-xs text-fg-muted text-left">
                {nameOf(f)}
              </span>
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}

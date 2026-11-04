// Picks a picture or video from the library, or adds one from the computer:
// for a theme's background and for the logo.
import { useRef, useState } from "react";
import { Upload } from "lucide-react";
import { mediaSlide } from "@ewport/core";
import { SlideView } from "../../shared/slides/SlideView.tsx";
import { ICON } from "../../shared/ui/index.ts";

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
    <div className="bg-file">
      <div className="bg-file-current">
        <div className="bg-file-thumb">
          {value && !missing && (
            <SlideView slide={mediaSlide(value)} theme={null} width={80} still />
          )}
        </div>
        <span className="bg-file-name" data-testid="picked-file">
          {!value ? `No ${noun} chosen` : missing ? `${nameOf(value)} (missing)` : nameOf(value)}
        </span>
        {files.length > 0 && (
          <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            Choose…
          </button>
        )}
        <button type="button" onClick={() => input.current?.click()}>
          <Upload {...ICON} aria-hidden /> Add {noun}…
        </button>
        {extra}
        <input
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
        <div className="bg-file-grid" role="group" aria-label={`Library ${noun}s`}>
          {files.map((f) => (
            <button
              key={f}
              type="button"
              className="bg-file-option"
              aria-pressed={f === value}
              title={nameOf(f)}
              onClick={() => {
                onChange(f);
                setOpen(false);
              }}
            >
              <SlideView slide={mediaSlide(f)} theme={null} width={96} still />
              <span>{nameOf(f)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

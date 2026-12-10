// Adding a link: a picture or video file is downloaded into the library (so it
// plays without the internet); a video site, or any page, is kept as a link
// and played on the output by the site's own player.
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { cleanUrl, embedOf, embedSlide, isMediaFileLink } from "@presenter/core";
import { SlideView } from "../../shared/slides/SlideView.tsx";
import { linkInfo } from "../../shared/data/sync.ts";
import {
  Button,
  cn,
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  IconButton,
  Input,
  Spacer,
  TEXT,
} from "../../shared/ui/index.ts";
import { FIELD_LABEL, FORM_ERROR } from "./classes.ts";

export function LinkDialog({
  onDownload,
  onAdd,
  onClose,
}: {
  /** Downloads a file into the library; resolves to its path, or null. */
  onDownload(url: string): Promise<string | null>;
  /** Keeps a link in the library, and with `schedule` adds it to the schedule too. */
  onAdd(url: string, title: string, schedule: boolean): Promise<void>;
  onClose(): void;
}) {
  const [typed, setTyped] = useState("");
  const [title, setTitle] = useState("");
  const [named, setNamed] = useState(false);
  const [busy, setBusy] = useState(false);
  const url = cleanUrl(typed);
  const file = Boolean(url && isMediaFileLink(url));
  const embed = url && !file ? embedOf(url) : null;

  // the video's title, as its site gives it, unless one has been typed
  useEffect(() => {
    if (!url || !embed || embed.page || named) return;
    let current = true;
    const timer = setTimeout(
      () => void linkInfo(url).then((info) => current && info.title && setTitle(info.title)),
      300,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [url]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await work();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      backdrop={{ onMouseDown: (e) => e.target === e.currentTarget && !busy && onClose() }}
      className="w-[min(680px,94vw)]"
      aria-label="Add a link"
      onKeyDown={(e) => e.key === "Escape" && !busy && onClose()}
    >
      <DialogHeader>
        <DialogTitle>Add a link</DialogTitle>
        <Spacer />
        <IconButton icon={X} label="Close" onClick={onClose} disabled={busy} />
      </DialogHeader>
      <div className="py-3.5 px-4 flex flex-col gap-2.5">
        {/* biome-ignore lint/a11y/noLabelWithoutControl: the control is inside the label (Input, Select, Textarea, Checkbox or ColorInput) */}
        <label className={FIELD_LABEL}>
          <span>Link</span>
          <Input
            className="w-full"
            autoFocus
            value={typed}
            placeholder="A YouTube, Facebook or Vimeo video, or a picture's or video's address"
            onChange={(e) => setTyped(e.target.value)}
          />
        </label>
        {typed.trim() && !url && (
          <p className={FORM_ERROR} role="alert">
            That isn't a web address (http or https).
          </p>
        )}
        {file && (
          <p className={TEXT.muted}>
            A picture or video file: it is downloaded into the library, so it plays without the
            internet.
          </p>
        )}
        {embed && (
          <div className="grid grid-cols-[300px_minmax(0,1fr)] gap-3.5 [align-items:start]">
            <SlideView
              slide={embedSlide(url!, title || embed.site)}
              theme={null}
              width={300}
              still
            />
            <div className="flex flex-col gap-2 min-w-0">
              {/* biome-ignore lint/a11y/noLabelWithoutControl: the control is inside the label (Input, Select, Textarea, Checkbox or ColorInput) */}
              <label className={FIELD_LABEL}>
                <span>Title</span>
                <Input
                  className="w-full"
                  value={title}
                  placeholder={embed.site}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    setNamed(true);
                  }}
                />
              </label>
              <ul className={cn(TEXT.muted, "m-0 pl-4 flex flex-col gap-1")}>
                <li>
                  {embed.page ? "A page" : `A ${embed.site} video`}, played on the output by{" "}
                  {embed.page ? "the site" : `${embed.site}'s player`}. It needs the internet at
                  church.
                </li>
                <li>
                  {embed.control
                    ? "The controls over Live play, pause, seek and mute it."
                    : "Its player can't be paused from here: take it off the output instead."}
                </li>
                {embed.page && (
                  <li className="text-warn">
                    Many sites don't allow being shown inside another page. If it stays blank, open
                    it in a browser instead.
                  </li>
                )}
              </ul>
            </div>
          </div>
        )}
      </div>
      <DialogFooter>
        {busy && <span className={TEXT.muted}>Working…</span>}
        <Spacer />
        <Button type="button" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        {file && (
          <Button
            type="button"
            variant="primary"
            disabled={busy}
            onClick={() => void run(() => onDownload(url!))}
          >
            Download into the library
          </Button>
        )}
        {embed && (
          <>
            <Button
              type="button"
              disabled={busy}
              onClick={() => void run(() => onAdd(url!, title, false))}
            >
              Add to the library
            </Button>
            <Button
              type="button"
              variant="primary"
              disabled={busy}
              onClick={() => void run(() => onAdd(url!, title, true))}
            >
              Add to the schedule
            </Button>
          </>
        )}
      </DialogFooter>
    </Dialog>
  );
}

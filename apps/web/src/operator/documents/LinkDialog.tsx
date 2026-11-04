// Adding a link: a picture or video file is downloaded into the library (so it
// plays without the internet); a video site, or any page, is kept as a link
// and played on the output by the site's own player.
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { cleanUrl, embedOf, embedSlide, isMediaFileLink } from "@ewport/core";
import { SlideView } from "../../shared/slides/SlideView.tsx";
import { linkInfo } from "../../shared/data/sync.ts";
import { IconButton } from "../../shared/ui/index.ts";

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
    <div
      className="modal-backdrop"
      onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}
    >
      <div
        className="modal link-dialog"
        role="dialog"
        aria-label="Add a link"
        onKeyDown={(e) => e.key === "Escape" && !busy && onClose()}
      >
        <header>
          <h2>Add a link</h2>
          <span className="spacer" />
          <IconButton icon={X} label="Close" onClick={onClose} disabled={busy} />
        </header>
        <div className="link-body">
          <label className="field">
            <span>Link</span>
            <input
              autoFocus
              value={typed}
              placeholder="A YouTube, Facebook or Vimeo video, or a picture's or video's address"
              onChange={(e) => setTyped(e.target.value)}
            />
          </label>
          {typed.trim() && !url && (
            <p className="form-error" role="alert">
              That isn't a web address (http or https).
            </p>
          )}
          {file && (
            <p className="muted">
              A picture or video file: it is downloaded into the library, so it plays without the
              internet.
            </p>
          )}
          {embed && (
            <div className="link-preview">
              <SlideView
                slide={embedSlide(url!, title || embed.site)}
                theme={null}
                width={300}
                still
              />
              <div className="link-facts">
                <label className="field">
                  <span>Title</span>
                  <input
                    value={title}
                    placeholder={embed.site}
                    onChange={(e) => {
                      setTitle(e.target.value);
                      setNamed(true);
                    }}
                  />
                </label>
                <ul className="muted">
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
                    <li className="warn-text">
                      Many sites don't allow being shown inside another page. If it stays blank,
                      open it in a browser instead.
                    </li>
                  )}
                </ul>
              </div>
            </div>
          )}
        </div>
        <footer>
          {busy && <span className="muted">Working…</span>}
          <span className="spacer" />
          <button type="button" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          {file && (
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => void run(() => onDownload(url!))}
            >
              Download into the library
            </button>
          )}
          {embed && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => void run(() => onAdd(url!, title, false))}
              >
                Add to the library
              </button>
              <button
                type="button"
                className="primary"
                disabled={busy}
                onClick={() => void run(() => onAdd(url!, title, true))}
              >
                Add to the schedule
              </button>
            </>
          )}
        </footer>
      </div>
    </div>
  );
}

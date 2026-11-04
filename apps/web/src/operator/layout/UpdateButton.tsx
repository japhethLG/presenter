import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { desktop, openLink, type DesktopUpdate } from "../../shared/platform/platform.ts";
import { applyUpdate, useUpdateReady } from "../../shared/platform/offline.ts";
import { Button, cn, ICON } from "../../shared/ui/index.ts";
import { BAR_BUTTON } from "./barButton.ts";

/** In the accent colour, as news (lighter under the pointer, as any bar button). */
const UPDATE = cn(BAR_BUTTON, "text-accent");

/** A newer version of the desktop app (updates.js), as it says: staged, or to download by hand. */
function useDesktopUpdate(): DesktopUpdate | null {
  const [update, setUpdate] = useState<DesktopUpdate | null>(null);
  useEffect(() => {
    if (!desktop?.updates) return;
    void desktop.updates.status().then((u) => u && setUpdate(u));
    return desktop.updates.onReady(setUpdate);
  }, []);
  return update;
}

/**
 * Shown once a newer version has been fetched; it goes in when pressed, never by itself: the web app's (a reload),
 * the desktop app's (a restart; quit meanwhile, it goes in anyway, and the next start is the new one).
 */
export function UpdateButton({ live }: { live: boolean }) {
  const web = useUpdateReady();
  const app = useDesktopUpdate();
  if (app?.manual)
    return (
      <Button
        type="button"
        variant="ghost"
        className={UPDATE}
        title={`Presenter ${app.version} is out. This copy can't update itself (it runs from its disk image, or can't be written to): download it from the website.`}
        onClick={() =>
          openLink(new URL("/presenter/", "https://bigclawdprojects.crabdance.com").href)
        }
      >
        <Download {...ICON} aria-hidden /> {app.version} is out
      </Button>
    );
  if (app)
    return (
      <Button
        type="button"
        variant="ghost"
        className={UPDATE}
        title={`Presenter ${app.version} is ready. Restart to use it; quitting puts it in too.`}
        onClick={() =>
          (!live ||
            confirm("Restarting takes what is live off the output for a moment. Restart now?")) &&
          void desktop?.updates?.install()
        }
      >
        <Download {...ICON} aria-hidden /> Restart to update
      </Button>
    );
  if (!web) return null;
  return (
    <Button
      type="button"
      variant="ghost"
      className={UPDATE}
      title="A new version of Presenter is ready. Reload to use it."
      onClick={() =>
        (!live ||
          confirm("Reloading takes what is live off the output for a moment. Reload now?")) &&
        applyUpdate()
      }
    >
      <Download {...ICON} aria-hidden /> Update ready
    </Button>
  );
}

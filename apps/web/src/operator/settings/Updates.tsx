// Settings, Updates (the desktop app only): this app's version, and looking
// for a newer one when asked, not only every few hours by itself
// (packages/electron-common/src/updates.ts). A newer one downloads in the background and is
// put in on a restart, as when it's found by itself (the bar's "Restart to
// update"). The web version updates itself (offline.ts): no section.
import { useEffect, useState } from "react";
import {
  desktop,
  openLink,
  type DesktopUpdate,
  type UpdateCheck,
} from "../../shared/platform/platform.ts";
import { Button, TEXT } from "../../shared/ui/index.ts";
import { H3, ROW, SECTION } from "./classes.ts";

/** The website's downloads, for a copy that can't put an update in itself. */
const DOWNLOADS = "https://bigclawdprojects.crabdance.com/presenter/";

/** What a check said, in words. */
function said(c: UpdateCheck): string {
  switch (c.state) {
    case "current":
      return `Presenter ${c.current} is the newest version.`;
    case "downloading":
      return `Presenter ${c.version} is out. It's downloading; once it's ready, restart to use it.`;
    case "ready":
      return `Presenter ${c.version} is ready. Restart to use it; quitting puts it in too.`;
    case "manual":
      return `Presenter ${c.version} is out. This copy can't update itself (it runs from its disk image, or can't be written to): download it from the website.`;
    case "error":
    case "unavailable":
      return c.message;
  }
}

export function UpdatesSettings({ live }: { live: boolean }) {
  const [version, setVersion] = useState<string | null>(null);
  const [check, setCheck] = useState<UpdateCheck | "checking" | null>(null);
  useEffect(() => {
    void desktop?.updates?.version?.().then(setVersion);
    // one found already (by itself, since this app started): said as a check would
    void desktop?.updates
      ?.status()
      .then(
        (u) =>
          u &&
          setCheck(
            (c) => c ?? { state: u.manual ? "manual" : "ready", current: "", version: u.version },
          ),
      );
    // one found meanwhile (this check's download done, or found by itself): ready, or to download by hand
    return desktop?.updates?.onReady((u: DesktopUpdate) =>
      setCheck((c) => ({
        state: u.manual ? "manual" : "ready",
        current: c && c !== "checking" ? c.current : "",
        version: u.version,
      })),
    );
  }, []);
  const look = async () => {
    setCheck("checking");
    try {
      setCheck((await desktop!.updates!.check!()) ?? null);
    } catch (e) {
      setCheck({
        state: "error",
        current: version ?? "",
        message: `Couldn't check: ${e instanceof Error ? e.message : e}`,
      });
    }
  };
  const done = check && check !== "checking" ? check : null;
  return (
    <section data-slot="settings-section" className={SECTION} aria-label="Updates">
      <h3 className={H3}>Presenter {version}</h3>
      <p className={TEXT.muted}>
        It looks for a newer version on the website by itself every few hours, and downloads it in
        the background. Restart to use it; quitting puts it in too.
      </p>
      <p className="text-md min-h-[1.4em]" role="status" data-testid="update-status">
        {check === "checking" ? "Checking…" : done ? said(done) : ""}
      </p>
      <div className={ROW}>
        <Button type="button" onClick={() => void look()} disabled={check === "checking"}>
          Check for updates
        </Button>
        {done?.state === "ready" && (
          <Button
            type="button"
            variant="primary"
            onClick={() =>
              (!live ||
                confirm(
                  "Restarting takes what is live off the output for a moment. Restart now?",
                )) &&
              void desktop?.updates?.install()
            }
          >
            Restart to update
          </Button>
        )}
        {done?.state === "manual" && (
          <Button type="button" onClick={() => openLink(DOWNLOADS)}>
            Download it
          </Button>
        )}
      </div>
    </section>
  );
}

/** Whether this app can be asked to look (the desktop app 0.19 and later). */
export const canCheckForUpdates = () => Boolean(desktop?.updates?.check);

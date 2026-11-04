// The web version keeps an offline copy of itself (sw.js, made by the build),
// so a closed tab, a reload or a new output window works without internet.
// This registers it and says when a newer build has been fetched and waits.
import { useEffect, useState } from "react";

// (not from sync.ts: the choir's page uses this too, and needs none of the sync)
const isDesktop = Boolean((globalThis as { presenterDesktop?: unknown }).presenterDesktop);

let waiting: ServiceWorker | null = null;
let asked = false;
const listeners = new Set<(ready: boolean) => void>();
const announce = (w: ServiceWorker | null) => {
  waiting = w;
  for (const l of listeners) l(Boolean(w));
};

/** In the web build's operator window and choir page (the desktop app carries its own pages). */
export function startOffline() {
  if (isDesktop || !("serviceWorker" in navigator) || !import.meta.env.PROD) return;
  // ask the browser not to clear the library when space is short (an installed app gets this more readily)
  void navigator.storage?.persist?.();
  navigator.serviceWorker
    .register("./sw.js")
    .then((reg) => {
      // a newer build is ready once it is installed while this one is in charge
      const watch = (w: ServiceWorker | null) => {
        if (!w) return;
        const check = () =>
          w.state === "installed" && navigator.serviceWorker.controller && announce(w);
        check();
        w.addEventListener("statechange", check);
      };
      watch(reg.waiting);
      watch(reg.installing);
      reg.addEventListener("updatefound", () => watch(reg.installing));
      // a window left open for days looks for one now and then
      setInterval(() => void reg.update().catch(() => {}), 30 * 60_000);
    })
    .catch((e) => console.warn("offline copy:", e));
  // the newer build took over because the operator asked: load it
  navigator.serviceWorker.addEventListener("controllerchange", () => asked && location.reload());
}

/** Whether a newer build is waiting. */
export function useUpdateReady(): boolean {
  const [ready, setReady] = useState(Boolean(waiting));
  useEffect(() => {
    listeners.add(setReady);
    return () => void listeners.delete(setReady);
  }, []);
  return ready;
}

/** Switches to the newer build, and reloads this window into it. */
export function applyUpdate() {
  if (!waiting) return;
  asked = true;
  waiting.postMessage("update");
}

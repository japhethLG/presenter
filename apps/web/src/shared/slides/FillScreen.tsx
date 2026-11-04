import { useEffect, useState } from "react";

/**
 * For the output and stage display windows. Opened on a screen of their own
 * (the address ends in #fill), they try to go full screen at once; a browser
 * that wants a click first gets a note asking for one, gone with the click.
 * A click anywhere toggles full screen either way.
 */
export function useFillScreen() {
  const [ask, setAsk] = useState(false);
  useEffect(() => {
    if (location.hash !== "#fill") return;
    document.documentElement.requestFullscreen().catch(() => setAsk(true));
    const onChange = () => document.fullscreenElement && setAsk(false);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  const toggle = () =>
    (document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen()
    ).catch(() => {});
  return {
    toggle,
    note: ask ? (
      <div
        data-slot="fill-note"
        className="pointer-events-none fixed bottom-[4vh] left-1/2 z-10 cursor-default rounded-[999px] bg-[rgb(20_21_24/0.92)] px-[18px] py-2.5 text-[#ebecee] [font:500_16px/1.2_system-ui,_sans-serif] [transform:translateX(-50%)]"
      >
        Click to fill this screen
      </div>
    ) : null,
  };
}

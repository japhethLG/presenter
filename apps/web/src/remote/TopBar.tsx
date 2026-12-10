import type { RemoteState } from "@presenter/protocol";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { Globe, type LucideIcon, Megaphone, Presentation, Wifi, WifiOff } from "lucide-react";
import { found } from "./Computers.tsx";
import type { Connection, RemoteClient } from "./client.ts";
import { ICON } from "./parts.ts";
import { Button } from "./ui/Button.tsx";
import { cn } from "./ui/cn.ts";
import { TOP_BAR, TOP_EYEBROW, WORDMARK } from "./ui/page.ts";
import { LINK, SMALL } from "./ui/text.ts";

const TONE: Record<string, string> = {
  ok: "text-ok",
  online: "text-accent",
  wait: "text-warn",
  bad: "text-live",
};
/** The top bar's buttons; on a phone, icons only. Pressed (on): the accent, but the pointer and a press still show. */
const TOP_BUTTON = [
  "min-h-9 px-3 text-md narrow:w-10 narrow:p-0",
  "aria-pressed:text-accent aria-pressed:border-accent aria-pressed:bg-accent-soft",
  "aria-pressed:hover:not-disabled:bg-surface-3 aria-pressed:active:not-disabled:bg-surface-4",
];

/** The bar on top: the name, how it's connected, the speaker view and the alerts. */
export function TopBar({
  conn,
  state,
  client,
  speaker,
  setSpeaker,
  onAlerts,
}: {
  conn: Connection;
  state?: RemoteState;
  client: RemoteClient;
  speaker: boolean;
  setSpeaker(on: boolean): void;
  onAlerts(): void;
}) {
  const navigate = useNavigate();
  const device = new URLSearchParams(useLocation({ select: (l) => l.hash })).get("device");
  const [tone, Icon, label]: [string, LucideIcon, string] =
    conn.phase === "in"
      ? conn.via === "online"
        ? ["online", Globe, "Online"]
        : ["ok", Wifi, "Local network"]
      : conn.phase === "out"
        ? ["bad", WifiOff, "Not let in"]
        : conn.phase === "code"
          ? ["wait", Wifi, "Not paired"]
          : conn.phase === "connecting"
            ? ["wait", Wifi, "Connecting"]
            : ["wait", WifiOff, conn.phase === "waiting" ? "Waiting" : "Reconnecting"];
  const alertsOn = Boolean(state && (state.alerts.message || state.alerts.nursery));
  return (
    <header className={cn(TOP_BAR)}>
      <span className={WORDMARK}>Presenter</span>
      <span className={TOP_EYEBROW}>Remote</span>
      <span
        className="inline-flex items-center gap-1.5 min-w-0 h-6.5 px-2.5 rounded-[13px] text-sm text-fg-muted bg-surface-2 border border-line narrower:max-w-[52vw]"
        data-testid="remote-route"
        title={
          conn.phase === "in"
            ? `${label} · controlling ${conn.computer ?? "the presenting computer"} · this device: ${conn.device.name}`
            : label
        }
      >
        <Icon {...ICON} size={14} className={cn("flex-none", TONE[tone])} />
        <span className="min-w-0 truncate">
          {conn.phase === "in" ? `${label} · ${conn.computer ?? conn.device.name}` : label}
        </span>
      </span>
      {/* the website's page, the account having more than one computer with the remote on: another of them (in the bar's type size, not SMALL) */}
      {client.onlinePage && found.computers.length > 1 && (
        <Button
          variant="bare"
          type="button"
          className={cn(LINK, "min-h-0 p-0")}
          // a new page: this one's connection ends with it
          onClick={() =>
            void navigate({
              to: "/remote/computers",
              search: { choose: true },
              reloadDocument: true,
            })
          }
        >
          Switch computer
        </Button>
      )}
      {/* online, from the website: the local network is only a link to tap (a page from the website can't reach it itself) */}
      {conn.phase === "in" && client.onlinePage && conn.lan?.[0] && device && (
        <a className={cn(LINK, SMALL)} href={`${conn.lan[0]}#device=${device}`}>
          Use the local network
        </a>
      )}
      <span className="flex-1" />
      {state && (
        <>
          <Button
            type="button"
            className={cn(TOP_BUTTON)}
            aria-pressed={alertsOn}
            aria-label={alertsOn ? "Alerts (on)" : "Alerts"}
            onClick={onAlerts}
          >
            <Megaphone {...ICON} size={16} />
            <span className="narrow:hidden">Alerts</span>
          </Button>
          <Button
            type="button"
            className={cn(TOP_BUTTON)}
            aria-pressed={speaker}
            aria-label="Speaker"
            onClick={() => setSpeaker(!speaker)}
          >
            <Presentation {...ICON} size={16} />
            <span className="narrow:hidden">Speaker</span>
          </Button>
        </>
      )}
    </header>
  );
}

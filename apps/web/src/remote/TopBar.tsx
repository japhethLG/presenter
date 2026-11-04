import { Globe, type LucideIcon, Megaphone, Presentation, Wifi, WifiOff } from "lucide-react";
import type { Connection, RemoteClient } from "./client.ts";
import { found } from "./Computers.tsx";
import type { RemoteState } from "@ewport/protocol";
import { ICON } from "./parts.ts";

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
  const device = new URLSearchParams(location.hash.slice(1)).get("device");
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
    <header className="top">
      <span className="wordmark">Presenter</span>
      <span className="eyebrow">Remote</span>
      <span
        className={`pill ${tone}`}
        data-testid="remote-route"
        title={
          conn.phase === "in"
            ? `${label} · controlling ${conn.computer ?? "the presenting computer"} · this device: ${conn.device.name}`
            : label
        }
      >
        <Icon {...ICON} size={14} />
        <span className="pill-text">
          {conn.phase === "in" ? `${label} · ${conn.computer ?? conn.device.name}` : label}
        </span>
      </span>
      {/* the website's page, the account having more than one computer with the remote on: another of them */}
      {client.onlinePage && found.computers.length > 1 && (
        <button
          type="button"
          className="link small"
          onClick={() => {
            location.hash = "choose";
            location.reload();
          }}
        >
          Switch computer
        </button>
      )}
      {/* online, from the website: the local network is only a link to tap (a page from the website can't reach it itself) */}
      {conn.phase === "in" && client.onlinePage && conn.lan?.[0] && device && (
        <a className="link small" href={`${conn.lan[0]}#device=${device}`}>
          Use the local network
        </a>
      )}
      <span className="spacer" />
      {state && (
        <>
          <button
            type="button"
            className="top-btn"
            aria-pressed={alertsOn}
            aria-label={alertsOn ? "Alerts (on)" : "Alerts"}
            onClick={onAlerts}
          >
            <Megaphone {...ICON} size={16} />
            <span className="top-btn-text">Alerts</span>
          </button>
          <button
            type="button"
            className="top-btn"
            aria-pressed={speaker}
            aria-label="Speaker"
            onClick={() => setSpeaker(!speaker)}
          >
            <Presentation {...ICON} size={16} />
            <span className="top-btn-text">Speaker</span>
          </button>
        </>
      )}
    </header>
  );
}

// The remote's panel (the top bar's Remote): on or off for this computer,
// where to open it (a QR code that pairs a device, and the address), the
// devices connected now, and the paired ones, each removable. The remote
// itself runs in useRemoteHost.ts (docs/remote.md).
import qrcode from "qrcode-generator";
import { useMemo } from "react";
import { X } from "lucide-react";
import type { RemoteHost } from "./useRemoteHost.ts";
import { IconButton } from "./ui.tsx";

/** A QR code as an SVG path: one square a dark module. */
function QrCode({ text, label }: { text: string; label: string }) {
  const { path, size } = useMemo(() => {
    const qr = qrcode(0, "M");
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    let d = "";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`;
    return { path: d, size: n + 8 };
  }, [text]);
  return (
    <svg className="qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}

const ago = (t?: number) => {
  if (!t) return "never";
  const days = Math.floor((Date.now() - t) / 86_400_000);
  return days < 1 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
};

export function RemotePanel({ host, presenting }: { host: RemoteHost; presenting: boolean }) {
  const { on, turn, status, online, connected, code, pairUrls, typeUrls, onlinePairUrl, devices, removeDevice } = host;
  return (
    <div className="popover-body remote-panel">
      <section>
        <h3>Remote</h3>
        <p className="muted">
          Phones, tablets and laptops control the service: Live and Preview as they look, the schedule and the library. They change nothing in the library. On this network, Presenter Companion on this
          computer serves it; where that can&apos;t be reached, it goes through the account&apos;s server, online.
        </p>
        {!on ? (
          <div className="field-row end">
            <button type="button" className="primary" onClick={() => turn(true)}>
              Turn on
            </button>
          </div>
        ) : (
          <>
            {status.phase === "starting" && <p className="muted">Starting…</p>}
            {status.phase === "no-companion" && (
              <p className="warn-text">Presenter Companion isn&apos;t running on this computer: the remote needs it. Install or start it (Settings, Companion app).</p>
            )}
            {status.phase === "old-companion" && <p className="warn-text">Update Presenter Companion to use the remote (its menu, Check for Updates).</p>}
            {status.phase === "elsewhere" && (
              <p className="warn-text">
                {presenting
                  ? "Another Presenter window on this computer (the desktop app, or another browser) has the remote: close it, or open its output window here."
                  : "Another window presents: the remote is that one's."}
              </p>
            )}
            {status.phase === "error" && <p className="warn-text">{status.why}</p>}
            {status.phase === "ready" && (
              <div className="remote-pair">
                <QrCode text={pairUrls[0]!} label="QR code to open the remote and pair a device" />
                <div className="remote-pair-text">
                  <p>Scan it with a phone or tablet on this network: the remote opens, and the device stays paired.</p>
                  <p className="muted">Or open this on the device, and enter the code:</p>
                  <ul className="remote-urls">
                    {typeUrls.map((u) => (
                      <li key={u}>
                        <code data-testid="remote-address">{u.replace(/\/$/, "")}</code>
                      </li>
                    ))}
                  </ul>
                  <p className="remote-code" data-testid="remote-code" aria-label={`Pairing code ${code}`}>
                    {`${code.slice(0, 3)} ${code.slice(3)}`}
                  </p>
                  <p className="muted small">A code lets a device in for ten minutes; it changes every five.</p>
                </div>
              </div>
            )}
            {/* the second way in: online, for a device that can't reach this computer (the network keeps devices apart, a firewall) */}
            {onlinePairUrl ? (
              <details className="remote-online" open={status.phase !== "ready" && status.phase !== "starting"}>
                <summary>Can&apos;t reach it on this network? Online instead</summary>
                <div className="remote-pair">
                  <QrCode text={onlinePairUrl} label="QR code to open the remote online and pair a device" />
                  <div className="remote-pair-text">
                    <p>Through the account&apos;s server: needs the internet on both. A device that came in on this network switches online by itself when it loses it.</p>
                    <code data-testid="remote-online-url">{onlinePairUrl}</code>
                  </div>
                </div>
              </details>
            ) : (
              <p className="muted small">
                {online.phase === "signed-out"
                  ? "Online: sign in to the church's account to reach this computer online too."
                  : online.phase === "connecting"
                    ? "Online: not connected (no internet?); trying again."
                    : null}
              </p>
            )}
            {connected.length > 0 && (
              <>
                <h4 className="eyebrow">Connected now</h4>
                <ul className="remote-devices" data-testid="remote-connected">
                  {connected.map((c) => (
                    <li key={c.key}>
                      <span>
                        {c.name} <span className="muted">{c.via === "online" ? "online" : c.address.replace(/^::ffff:/, "")}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <div className="field-row end">
              <button type="button" onClick={() => turn(false)}>
                Turn off
              </button>
            </div>
          </>
        )}
        {devices.length > 0 && (
          <>
            <h4 className="eyebrow">Paired devices</h4>
            <ul className="remote-devices" data-testid="remote-devices">
              {devices.map((d) => (
                <li key={d.id}>
                  <span>
                    {d.name} <span className="muted">last seen {ago(d.seen)}</span>
                  </span>
                  <IconButton icon={X} label={`Remove ${d.name}`} onClick={() => removeDevice(d.id)} />
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}

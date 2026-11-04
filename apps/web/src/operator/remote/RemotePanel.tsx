// The remote's panel (the top bar's Remote): on or off for this computer,
// how a device gets in (a QR code that pairs it, or an address and a code
// typed on it), the online way in, and the devices: the paired ones and the
// ones connected now, in one list. The remote itself runs in useRemoteHost.ts
// (docs/remote.md).
import qrcode from "qrcode-generator";
import { useEffect, useMemo, useState } from "react";
import { Check, Copy, X } from "lucide-react";
import type { ConnectedRemote, RemoteHost } from "./useRemoteHost.ts";
import { IconButton } from "../../shared/ui/index.ts";

/** A QR code as an SVG path: one square a dark module. */
function QrCode({ text, label }: { text: string; label: string }) {
  const { path, size } = useMemo(() => {
    const qr = qrcode(0, "M");
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    let d = "";
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`;
    return { path: d, size: n + 8 };
  }, [text]);
  return (
    <svg
      className="qr"
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
    >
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

const bare = (u: string) => u.replace(/\/$/, "");

/** An address with a button that copies it. */
function Address({ url, testId }: { url: string; testId?: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <div className="remote-address">
      <code data-testid={testId}>{bare(url)}</code>
      <IconButton
        icon={copied ? Check : Copy}
        label={copied ? "Copied" : `Copy ${bare(url)}`}
        onClick={() =>
          void navigator.clipboard?.writeText(bare(url)).then(
            () => setCopied(true),
            () => {},
          )
        }
      />
    </div>
  );
}

/** The code to type, and how long until the next one shows. */
function PairCode({ code, changes, lasts }: { code: string; changes: number; lasts: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, changes - now);
  const s = Math.ceil(left / 1000);
  return (
    <div className="remote-code-box">
      <p className="remote-code" data-testid="remote-code" aria-label={`Pairing code ${code}`}>
        {`${code.slice(0, 3)} ${code.slice(3)}`}
      </p>
      <div className="remote-code-meter" aria-hidden>
        <span style={{ width: `${(left / lasts) * 100}%` }} />
      </div>
      <p className="muted small" title="A code lets a device in for ten minutes after it shows.">
        New code in {Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}
      </p>
    </div>
  );
}

/** What remotes call this computer, choosing between the account's computers; renamed here. */
function ComputerName({ name, rename }: { name: string; rename(name: string): void }) {
  const [editing, setEditing] = useState<string | null>(null);
  if (editing === null)
    return (
      <p className="remote-computer muted small">
        <span>
          Remotes see this computer as <strong data-testid="remote-computer">{name}</strong>
        </span>
        <button type="button" className="link-btn" onClick={() => setEditing(name)}>
          Rename
        </button>
      </p>
    );
  const done = () => {
    rename(editing);
    setEditing(null);
  };
  return (
    <form
      className="remote-computer"
      onSubmit={(e) => {
        e.preventDefault();
        done();
      }}
    >
      <input
        aria-label="This computer's name"
        value={editing}
        maxLength={60}
        autoFocus
        onChange={(e) => setEditing(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            setEditing(null);
          }
        }}
      />
      <button type="submit">Save</button>
    </form>
  );
}

type Row = {
  id: string;
  name: string;
  connected?: ConnectedRemote;
  seen?: number;
  paired: boolean;
};

export function RemotePanel({ host, presenting }: { host: RemoteHost; presenting: boolean }) {
  const {
    on,
    turn,
    status,
    online,
    connected,
    code,
    codeChanges,
    codeLasts,
    pairUrls,
    typeUrls,
    onlinePairUrl,
    devices,
    removeDevice,
    computer,
    renameComputer,
  } = host;
  // one list: each paired device (connected now or when last seen), then the ones in without pairing (signed in to the account)
  const rows: Row[] = [
    ...devices.map((d) => ({
      id: d.id,
      name: d.name,
      seen: d.seen,
      paired: true,
      connected: connected.find((c) => c.device === d.id),
    })),
    ...connected
      .filter((c) => !c.device || !devices.some((d) => d.id === c.device))
      .map((c) => ({ id: c.key, name: c.name, paired: false, connected: c })),
  ].sort((a, b) => Number(!!b.connected) - Number(!!a.connected));
  const live = connected.length;
  const chip = !on
    ? { text: "Off", tone: "off" }
    : status.phase === "ready"
      ? { text: live ? `On · ${live} connected` : "On", tone: "on" }
      : status.phase === "starting"
        ? { text: "Starting", tone: "off" }
        : onlinePairUrl
          ? { text: live ? `Online only · ${live} connected` : "Online only", tone: "warn" }
          : { text: "Not reachable", tone: "warn" };
  const [primary, ...others] = typeUrls;
  return (
    <div className="popover-body remote-panel">
      <section>
        <header className="remote-head">
          <h3>Remote</h3>
          <span className={`remote-chip ${chip.tone}`} data-testid="remote-state">
            <span className="dot" aria-hidden />
            {chip.text}
          </span>
          {on && (
            <button type="button" className="remote-turn-off" onClick={() => turn(false)}>
              Turn off
            </button>
          )}
        </header>

        {!on ? (
          <div className="remote-off">
            <p className="muted">
              Control the service from a phone, tablet or laptop: Live, Preview, the schedule and
              the library.
            </p>
            <button type="button" className="primary" onClick={() => turn(true)}>
              Turn on
            </button>
          </div>
        ) : (
          <>
            {status.phase === "starting" && <p className="muted">Starting…</p>}
            {status.phase === "no-companion" && (
              <p className="warn-text">
                Presenter Companion isn&apos;t running on this computer, and this network needs it.
                Install or start it (Settings, Companion app).
              </p>
            )}
            {status.phase === "old-companion" && (
              <p className="warn-text">
                Update Presenter Companion to use the remote on this network (its menu, Check for
                Updates).
              </p>
            )}
            {status.phase === "elsewhere" && (
              <p className="warn-text">
                {presenting
                  ? "Another Presenter window on this computer (the desktop app, or another browser) has the remote: close it, or open its output window here."
                  : "Another window presents: the remote is that one's."}
              </p>
            )}
            {status.phase === "error" && <p className="warn-text">{status.why}</p>}

            {status.phase === "ready" && primary && (
              <div className="remote-pair">
                <QrCode text={pairUrls[0]!} label="QR code to open the remote and pair a device" />
                <div className="remote-pair-text">
                  <p className="remote-step">Scan with a device on this network, or open</p>
                  <Address url={primary} testId="remote-address" />
                  {others.length > 0 && (
                    <details className="remote-others">
                      <summary>
                        {others.length} other address{others.length === 1 ? "" : "es"}
                      </summary>
                      {others.map((u) => (
                        <Address key={u} url={u} testId="remote-address" />
                      ))}
                    </details>
                  )}
                  <p className="remote-step">and enter</p>
                  <PairCode code={code} changes={codeChanges} lasts={codeLasts} />
                </div>
              </div>
            )}

            {/* the second way in: online, for a device that can't reach this computer (the network keeps devices apart, a firewall) */}
            {onlinePairUrl ? (
              <details
                className="remote-online"
                open={status.phase !== "ready" && status.phase !== "starting"}
              >
                <summary>Not on this network? Connect online</summary>
                <div className="remote-pair">
                  <QrCode
                    text={onlinePairUrl}
                    label="QR code to open the remote online and pair a device"
                  />
                  <div className="remote-pair-text">
                    <p className="muted">
                      Through the account&apos;s server; needs the internet on both. A device on
                      this network switches online by itself if it loses it.
                    </p>
                    <code className="remote-online-url" data-testid="remote-online-url">
                      {onlinePairUrl}
                    </code>
                  </div>
                </div>
              </details>
            ) : online.phase === "signed-out" ? (
              <p className="muted small remote-note">
                Sign in to the church&apos;s account to reach this computer online too.
              </p>
            ) : online.phase === "connecting" ? (
              <p className="muted small remote-note">
                Online: not connected (no internet?); trying again.
              </p>
            ) : null}
            <ComputerName name={computer} rename={renameComputer} />
          </>
        )}
      </section>

      {rows.length > 0 && (
        <section className="remote-devices-box">
          <h4 className="eyebrow">Devices</h4>
          <ul className="remote-devices" data-testid="remote-devices">
            {rows.map((r) => {
              const c = r.connected;
              const where = c
                ? c.via === "online"
                  ? "Online"
                  : `This network · ${c.address.replace(/^::ffff:/, "")}`
                : `Last seen ${ago(r.seen)}`;
              return (
                <li
                  key={r.id}
                  className={c ? `on ${c.via}` : "away"}
                  data-testid={c ? "remote-connected" : undefined}
                >
                  <span className="dot" aria-hidden />
                  <span className="remote-device">
                    <span className="name">{r.name}</span>
                    <span className="muted small">
                      {c ? "Connected · " : ""}
                      {where}
                      {r.paired ? "" : " · signed in"}
                    </span>
                  </span>
                  {r.paired && (
                    <IconButton
                      icon={X}
                      label={`Remove ${r.name}`}
                      onClick={() => removeDevice(r.id)}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

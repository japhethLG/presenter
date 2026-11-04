// The remote's panel (the top bar's Remote): on or off for this computer,
// how a device gets in (a QR code that pairs it, or an address and a code
// typed on it), the online way in, and the devices: the paired ones and the
// ones connected now, in one list. The remote itself runs in useRemoteHost.ts
// (docs/remote.md).
import qrcode from "qrcode-generator";
import { useEffect, useMemo, useState } from "react";
import { Check, Copy, X } from "lucide-react";
import type { ConnectedRemote, RemoteHost } from "./useRemoteHost.ts";
import {
  BG_CLEAR,
  Button,
  cn,
  Eyebrow,
  IconButton,
  Input,
  PopoverBody,
  TEXT,
} from "../../shared/ui/index.ts";

/** Small quiet text in the panel (`.muted.small`: the panel's `.small` outranked `.muted`'s size). */
const SMALL = cn(TEXT.muted, "text-xs");
/** Warning words (the old `.warn-text`). */
const WARN = "text-warn";
/** A coloured dot (`.remote-panel .dot`), grey unless its chip or row says otherwise. */
const DOT = "flex-none w-[7px] h-[7px] rounded-[50%] bg-fg-subtle";
/** A disclosure's summary (`.remote-panel summary`): quiet, lit under the pointer, ringed with keyboard focus. */
const SUMMARY = cn(
  "cursor-pointer w-fit text-sm text-fg-muted rounded-[3px] [outline:none] hover:text-fg",
  "focus-visible:[outline:2px_solid_var(--accent)] focus-visible:outline-offset-2",
);
/**
 * Rename (`.remote-computer .link-btn`): a link-like button. Its hover rule outranked the button's,
 * so pointed at (and pressed) it stays clear, underlined; pressed by the keyboard it shows the
 * button's pressed colour.
 */
const LINK_BUTTON = cn(
  "h-auto p-0 border-0 border-none border-current text-accent text-sm",
  BG_CLEAR,
  "enabled:hover:bg-transparent enabled:hover:bg-position-[0_0] enabled:hover:underline",
  "enabled:hover:active:bg-transparent enabled:hover:active:bg-position-[0_0]",
);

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
      className="flex-none w-35 h-35 rounded-md"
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
function Address({ url, testId, className }: { url: string; testId?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <div
      className={cn(
        "flex items-center gap-0.5 min-w-0 h-control pl-2 border border-line rounded-sm bg-surface-1",
        className,
      )}
    >
      <code
        className="flex-1 min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-sm text-fg"
        data-testid={testId}
      >
        {bare(url)}
      </code>
      <IconButton
        className="h-6.5 w-6.5"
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
    <div className="flex flex-col gap-1">
      <p
        className="m-0 leading-[1.1] text-[28px] font-bold tracking-[0.12em] tabular-nums text-fg"
        data-testid="remote-code"
        aria-label={`Pairing code ${code}`}
      >
        {`${code.slice(0, 3)} ${code.slice(3)}`}
      </p>
      <div className="h-[3px] rounded-[2px] bg-surface-4 overflow-hidden" aria-hidden>
        <span
          className="block h-full bg-accent [transition:width_1s_linear]"
          style={{ width: `${(left / lasts) * 100}%` }}
        />
      </div>
      <p className={SMALL} title="A code lets a device in for ten minutes after it shows.">
        New code in {Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}
      </p>
    </div>
  );
}

/** This computer's name and Rename, or the field renaming it (`.remote-computer`). */
const COMPUTER = "m-0 flex items-center gap-2 min-h-control";

/** What remotes call this computer, choosing between the account's computers; renamed here. */
function ComputerName({ name, rename }: { name: string; rename(name: string): void }) {
  const [editing, setEditing] = useState<string | null>(null);
  if (editing === null)
    return (
      <p className={cn(COMPUTER, SMALL)}>
        <span className="flex-1 min-w-0 overflow-hidden text-ellipsis whitespace-nowrap">
          Remotes see this computer as{" "}
          <strong className="text-fg font-medium" data-testid="remote-computer">
            {name}
          </strong>
        </span>
        <Button type="button" className={LINK_BUTTON} onClick={() => setEditing(name)}>
          Rename
        </Button>
      </p>
    );
  const done = () => {
    rename(editing);
    setEditing(null);
  };
  return (
    <form
      className={COMPUTER}
      onSubmit={(e) => {
        e.preventDefault();
        done();
      }}
    >
      <Input
        className="flex-1 min-w-0"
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
      <Button type="submit">Save</Button>
    </form>
  );
}

/** Whether the remote is on (`.remote-chip`): green on, amber when only partly. */
const CHIP = cn(
  "group/chip inline-flex items-center gap-1.5 h-5 px-2 rounded-[10px] border border-line-strong",
  "text-xs text-fg-muted whitespace-nowrap",
  "data-[tone=on]:text-ok data-[tone=on]:border-[color:color-mix(in_srgb,var(--ok)_45%,transparent)]",
  "data-[tone=warn]:text-warn",
  "data-[tone=warn]:border-[color:color-mix(in_srgb,var(--warn)_50%,transparent)]",
);
const CHIP_DOT = "group-data-[tone=on]/chip:bg-ok group-data-[tone=warn]/chip:bg-warn";
/** A way in (`.remote-pair`): its QR code, and what to do beside it. */
const PAIR = "flex gap-3.5 items-start mt-1";
const PAIR_TEXT = "flex-1 min-w-0 flex flex-col gap-1.5";
/** A step of pairing (`.remote-step`). */
const STEP = "text-sm text-fg-muted";
/** A device (`.remote-devices li`), with a line between it and the one before. */
const DEVICE = cn(
  "group/device flex items-center gap-2.5 min-h-10 py-0 pr-0.5 pl-1",
  "[li+&]:border-t [li+&]:border-t-line",
);
/** Its dot: green connected on this network, accent online. */
const DEVICE_DOT = "group-data-[via=lan]/device:bg-ok group-data-[via=online]/device:bg-accent";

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
    <PopoverBody className="[&_h3]:text-md [&_h3]:text-fg">
      <section>
        <header className="flex items-center gap-2">
          <h3>Remote</h3>
          <span className={CHIP} data-tone={chip.tone} data-testid="remote-state">
            <span className={cn(DOT, CHIP_DOT)} aria-hidden />
            {chip.text}
          </span>
          {on && (
            <Button
              type="button"
              className="ml-auto h-6 px-2.5 text-sm"
              onClick={() => turn(false)}
            >
              Turn off
            </Button>
          )}
        </header>

        {!on ? (
          <div className="flex flex-col items-start gap-2.5">
            <p className={TEXT.muted}>
              Control the service from a phone, tablet or laptop: Live, Preview, the schedule and
              the library.
            </p>
            <Button type="button" variant="primary" onClick={() => turn(true)}>
              Turn on
            </Button>
          </div>
        ) : (
          <>
            {status.phase === "starting" && <p className={TEXT.muted}>Starting…</p>}
            {status.phase === "no-companion" && (
              <p className={WARN}>
                Presenter Companion isn&apos;t running on this computer, and this network needs it.
                Install or start it (Settings, Companion app).
              </p>
            )}
            {status.phase === "old-companion" && (
              <p className={WARN}>
                Update Presenter Companion to use the remote on this network (its menu, Check for
                Updates).
              </p>
            )}
            {status.phase === "elsewhere" && (
              <p className={WARN}>
                {presenting
                  ? "Another Presenter window on this computer (the desktop app, or another browser) has the remote: close it, or open its output window here."
                  : "Another window presents: the remote is that one's."}
              </p>
            )}
            {status.phase === "error" && <p className={WARN}>{status.why}</p>}

            {status.phase === "ready" && primary && (
              <div className={PAIR}>
                <QrCode text={pairUrls[0]!} label="QR code to open the remote and pair a device" />
                <div className={PAIR_TEXT}>
                  <p className={STEP}>Scan with a device on this network, or open</p>
                  <Address url={primary} testId="remote-address" />
                  {others.length > 0 && (
                    <details className="flex flex-col gap-1">
                      <summary className={SUMMARY}>
                        {others.length} other address{others.length === 1 ? "" : "es"}
                      </summary>
                      {others.map((u) => (
                        <Address key={u} url={u} testId="remote-address" className="mt-1" />
                      ))}
                    </details>
                  )}
                  <p className={STEP}>and enter</p>
                  <PairCode code={code} changes={codeChanges} lasts={codeLasts} />
                </div>
              </div>
            )}

            {/* the second way in: online, for a device that can't reach this computer (the network keeps devices apart, a firewall) */}
            {onlinePairUrl ? (
              <details
                className="group/online pt-2 border-t border-t-line"
                open={status.phase !== "ready" && status.phase !== "starting"}
              >
                <summary className={cn(SUMMARY, "group-open/online:mb-2")}>
                  Not on this network? Connect online
                </summary>
                <div className={PAIR}>
                  <QrCode
                    text={onlinePairUrl}
                    label="QR code to open the remote online and pair a device"
                  />
                  <div className={PAIR_TEXT}>
                    <p className={TEXT.muted}>
                      Through the account&apos;s server; needs the internet on both. A device on
                      this network switches online by itself if it loses it.
                    </p>
                    <code
                      className="text-xs break-all text-fg-muted"
                      data-testid="remote-online-url"
                    >
                      {onlinePairUrl}
                    </code>
                  </div>
                </div>
              </details>
            ) : online.phase === "signed-out" ? (
              <p className={cn(SMALL, "m-0")}>
                Sign in to the church&apos;s account to reach this computer online too.
              </p>
            ) : online.phase === "connecting" ? (
              <p className={cn(SMALL, "m-0")}>
                Online: not connected (no internet?); trying again.
              </p>
            ) : null}
            <ComputerName name={computer} rename={renameComputer} />
          </>
        )}
      </section>

      {rows.length > 0 && (
        <section>
          <Eyebrow as="h4">Devices</Eyebrow>
          <ul className="list-none m-0 p-0 flex flex-col gap-0.5" data-testid="remote-devices">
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
                  className={DEVICE}
                  data-via={c?.via}
                  data-testid={c ? "remote-connected" : undefined}
                >
                  <span className={cn(DOT, DEVICE_DOT)} aria-hidden />
                  <span className="flex-1 min-w-0 flex flex-col leading-[1.3]">
                    <span className="text-md text-fg overflow-hidden text-ellipsis whitespace-nowrap">
                      {r.name}
                    </span>
                    <span className={cn(SMALL, "overflow-hidden text-ellipsis whitespace-nowrap")}>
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
    </PopoverBody>
  );
}

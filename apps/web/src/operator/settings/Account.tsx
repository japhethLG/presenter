import { useEffect, useRef, useState } from "react";
import { Cloud, CloudOff, LogOut, RefreshCw, UserRound } from "lucide-react";
import {
  account,
  accountInfo,
  changePassword,
  songsPageUrl,
  isDesktop,
  onStatus,
  ownServer,
  signIn,
  signOut,
  signOutOthers,
  syncNow,
  syncStatus,
  type AccountInfo,
  type SyncStatus,
} from "../../shared/data/sync.ts";
import {
  Button,
  cn,
  FieldRow,
  ICON,
  Input,
  Popover,
  PopoverBody,
  TEXT,
} from "../../shared/ui/index.ts";
import { FIELD_LABEL, H3, ROW, SECTION } from "./classes.ts";

/** The server the desktop app offers first: where the web version lives. */
const DEFAULT_SERVER = "https://bigclawdprojects.crabdance.com/presenter/";

/** What went wrong, under a form (the old `.form-error`). */
const FORM_ERROR = "text-danger text-sm";

/**
 * The top bar's sync button (`.bar-btn.sync-btn`): a ghost button, lit while its popover is open;
 * offline it is in the warning colour, which outranked the open and pointed-at colours.
 */
const SYNC_BUTTON = cn(
  "px-2",
  "aria-expanded:bg-surface-3 aria-expanded:bg-position-[initial] aria-expanded:text-fg",
  "data-[state=offline]:text-warn data-[state=offline]:enabled:hover:text-warn",
);
/** The syncing icon turning (`.spin`), still with reduced motion. */
const SPIN = "animate-[spin_1s_linear_infinite] motion-reduce:animate-none";

export function useSyncStatus(): SyncStatus {
  const [s, setS] = useState(syncStatus);
  useEffect(() => onStatus(setS), []);
  return s;
}

/** The sign-in form: the whole page in the web version, a popover's body in the desktop app. */
function SignInForm({ withServer, onDone }: { withServer: boolean; onDone(): void }) {
  const [server, setServer] = useState(DEFAULT_SERVER);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="flex flex-col gap-2.5"
      aria-label="Sign in"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        let address = withServer ? server.trim() : ownServer();
        if (!address.endsWith("/")) address += "/";
        const problem = await signIn(address, name.trim(), password);
        setBusy(false);
        if (problem) return setError(problem);
        onDone();
      }}
    >
      {withServer && (
        <label className={FIELD_LABEL}>
          <span>Server</span>
          <Input
            type="url"
            className="w-full"
            required
            value={server}
            onChange={(e) => setServer(e.target.value)}
          />
        </label>
      )}
      <label className={FIELD_LABEL}>
        <span>User name</span>
        <Input
          className="w-full"
          autoComplete="username"
          required
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <label className={FIELD_LABEL}>
        <span>Password</span>
        <Input
          type="password"
          className="w-full"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      {error && (
        <p className={FORM_ERROR} role="alert">
          {error}
        </p>
      )}
      <Button type="submit" variant="primary" className="self-stretch mt-1" disabled={busy}>
        {busy ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}

/** The web version's first page: its library is on the server, under an account. */
export function SignInPage({ planner = false, onDone }: { planner?: boolean; onDone(): void }) {
  return (
    <main className="h-screen flex items-center justify-center p-4">
      <div className="w-[min(360px,100%)] flex flex-col gap-3 p-6 bg-surface-1 rounded-[8px] [box-shadow:0_0_0_1px_var(--border)]">
        <h1 className="font-semibold text-lg tracking-[-0.005em] ml-1 p-0">
          {planner ? "Presenter · Planner" : "Presenter"}
        </h1>
        <p className={TEXT.muted}>
          {planner
            ? "Sign in with your church's account to prepare services: its songs, Bibles and schedules. Whoever runs the service sees your changes."
            : "Sign in to your church's library. Your songs, schedules and media are kept on the server and on this computer."}
        </p>
        <SignInForm withServer={false} onDone={onDone} />
      </div>
    </main>
  );
}

const ago = (at: number) => {
  const s = Math.round((Date.now() - at) / 1000);
  return s < 60
    ? "just now"
    : s < 3600
      ? `${Math.round(s / 60)} min ago`
      : new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
};

/** The top bar's sync button, and its popover: who is signed in, the last sync, sign out. */
export function SyncButton({ onAccountSettings }: { onAccountSettings(): void }) {
  const status = useSyncStatus();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const a = account();
  const { icon: Icon, label } =
    status.state === "synced"
      ? { icon: Cloud, label: "Synced" }
      : status.state === "syncing"
        ? { icon: RefreshCw, label: "Syncing…" }
        : status.state === "offline"
          ? { icon: CloudOff, label: "Offline" }
          : { icon: CloudOff, label: "Sync off" };
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        ref={button}
        className={SYNC_BUTTON}
        data-state={status.state}
        aria-label={`Sync: ${label}`}
        aria-expanded={open}
        title={
          status.state === "offline"
            ? "Can't reach the server. Everything is kept on this computer and sent when the connection is back."
            : label
        }
        onClick={() => setOpen((o) => !o)}
      >
        <Icon {...ICON} aria-hidden className={status.state === "syncing" ? SPIN : undefined} />{" "}
        <span>{label}</span>
      </Button>
      <Popover label="Sync" open={open} onClose={() => setOpen(false)} anchor={button}>
        <PopoverBody>
          <section>
            <h3>Sync</h3>
            {a ? (
              <>
                <p>
                  Signed in as <strong data-testid="account-name">{a.name}</strong>
                  {isDesktop && (
                    <>
                      {" "}
                      at <code>{new URL(a.server).host}</code>
                    </>
                  )}
                </p>
                <p className={TEXT.muted}>
                  {status.state === "synced"
                    ? `Everything is saved on the server. Last synced ${ago(status.at)}.`
                    : status.state === "offline"
                      ? `Can't reach the server. ${status.waiting} ${status.waiting === 1 ? "change is" : "changes are"} kept on this computer and will be sent when the connection is back.`
                      : "Syncing…"}
                </p>
                <FieldRow end>
                  <Button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      onAccountSettings();
                    }}
                  >
                    <UserRound {...ICON} aria-hidden /> Account…
                  </Button>
                  <Button type="button" onClick={() => void syncNow()}>
                    <RefreshCw {...ICON} aria-hidden /> Sync now
                  </Button>
                  <Button type="button" onClick={() => void signOut().then(() => setOpen(false))}>
                    <LogOut {...ICON} aria-hidden /> Sign out
                  </Button>
                </FieldRow>
                {!isDesktop && (
                  <p className={TEXT.muted}>Signing out removes the library from this computer.</p>
                )}
              </>
            ) : (
              <>
                <p className={TEXT.muted}>
                  The library is only on this computer. Sign in to an account to keep it on a server
                  and share it with your other computers.
                </p>
                <SignInForm withServer onDone={() => setOpen(false)} />
              </>
            )}
          </section>
        </PopoverBody>
      </Popover>
    </>
  );
}

/** A row of a section's actions and a note (`.settings-actions`); tests find it by `data-slot`. */
const ACTIONS = "flex items-center gap-2.5 flex-wrap";
/** One of the account's facts (`.settings-facts dd`), ending in "…" when long. */
const FACT = "m-0 text-fg min-w-0 overflow-hidden text-ellipsis";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The Settings dialog's account section: who is signed in, the password, the other computers, signing out. */
export function AccountSettings() {
  useSyncStatus(); // drawn again when signing in or out
  const a = account();
  const [info, setInfo] = useState<AccountInfo | null | undefined>(undefined);
  const token = a?.token;
  useEffect(() => {
    if (token) void accountInfo().then(setInfo);
  }, [token]);
  if (!a)
    return (
      <section data-slot="settings-section" className={SECTION} aria-label="Account">
        <h3 className={H3}>Account</h3>
        <p className={TEXT.muted}>
          The library is only on this computer. Sign in to an account to keep it on a server and
          share it with your other computers.
        </p>
        <SignInForm withServer onDone={() => {}} />
      </section>
    );
  return (
    <>
      <section data-slot="settings-section" className={SECTION} aria-label="Account">
        <h3 className={H3}>Account</h3>
        <dl className="m-0 grid grid-cols-[max-content_1fr] gap-[6px_16px] text-md">
          <div className="contents">
            <dt className="text-fg-subtle">User name</dt>
            <dd className={FACT} data-testid="account-user">
              {a.name}
            </dd>
          </div>
          <div className="contents">
            <dt className="text-fg-subtle">Server</dt>
            <dd className={FACT}>{new URL(a.server).host}</dd>
          </div>
          {info && (
            <div className="contents">
              <dt className="text-fg-subtle">Since</dt>
              <dd className={FACT}>
                {new Date(info.created).toLocaleDateString([], {
                  year: "numeric",
                  month: "long",
                  day: "numeric",
                })}
              </dd>
            </div>
          )}
          {info && (
            <div className="contents">
              <dt className="text-fg-subtle">Signed in on</dt>
              <dd className={FACT} data-testid="account-devices">
                {plural(info.devices, "computer or browser", "computers and browsers")}
              </dd>
            </div>
          )}
        </dl>
        {info === null && (
          <p className={TEXT.muted}>
            Can't reach the server just now; the details above are this computer's.
          </p>
        )}
        <p className={TEXT.muted}>
          The user name can't be changed here. Ask whoever runs the server for a new account.
        </p>
      </section>
      <SongsPage shown={info?.songsPage} />
      <PasswordForm name={a.name} onChanged={() => void accountInfo().then(setInfo)} />
      <section data-slot="settings-section" className={SECTION} aria-label="Signing out">
        <h3 className={H3}>Signing out</h3>
        <OtherDevices count={info?.devices} onDone={() => void accountInfo().then(setInfo)} />
        <div data-slot="settings-actions" className={ACTIONS}>
          <Button type="button" onClick={() => void signOut()}>
            <LogOut {...ICON} aria-hidden /> Sign out
          </Button>
          <span className={TEXT.muted}>
            {isDesktop
              ? "The library stays on this computer; it stops syncing."
              : "The library is removed from this browser; it stays on the server."}
          </span>
        </div>
      </section>
    </>
  );
}

function PasswordForm({ name, onChanged }: { name: string; onChanged(): void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      data-slot="settings-section"
      className={SECTION}
      aria-label="Change password"
      onSubmit={async (e) => {
        e.preventDefault();
        if (next.length < 8)
          return setMessage({ text: "The new password needs at least 8 characters.", error: true });
        if (next !== again)
          return setMessage({ text: "The new passwords are not the same.", error: true });
        setBusy(true);
        const problem = await changePassword(current, next);
        setBusy(false);
        if (problem) return setMessage({ text: problem, error: true });
        setCurrent("");
        setNext("");
        setAgain("");
        setMessage({
          text: "Password changed. Your other computers and browsers were signed out; sign in there with the new one.",
          error: false,
        });
        onChanged();
      }}
    >
      <h3 className={H3}>Password</h3>
      {/* for password managers: whose password this is */}
      <Input type="text" autoComplete="username" value={name} readOnly hidden />
      <label className={FIELD_LABEL}>
        <span>Current password</span>
        <Input
          type="password"
          autoComplete="current-password"
          required
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
        />
      </label>
      <div className={ROW}>
        <label className={cn(FIELD_LABEL, "flex-1 min-w-0")}>
          <span>New password</span>
          <Input
            type="password"
            autoComplete="new-password"
            required
            value={next}
            onChange={(e) => setNext(e.target.value)}
          />
        </label>
        <label className={cn(FIELD_LABEL, "flex-1 min-w-0")}>
          <span>New password again</span>
          <Input
            type="password"
            autoComplete="new-password"
            required
            value={again}
            onChange={(e) => setAgain(e.target.value)}
          />
        </label>
      </div>
      {message && (
        <p
          className={message.error ? FORM_ERROR : "text-fg-muted text-sm"}
          role={message.error ? "alert" : "status"}
        >
          {message.text}
        </p>
      )}
      <div data-slot="settings-actions" className={ACTIONS}>
        <Button type="submit" disabled={busy}>
          {busy ? "Changing…" : "Change password"}
        </Button>
        <span className={TEXT.muted}>
          At least 8 characters. Your other computers are signed out.
        </span>
      </div>
    </form>
  );
}

function OtherDevices({ count, onDone }: { count: number | undefined; onDone(): void }) {
  const [note, setNote] = useState("");
  if (count === undefined) return null;
  const others = count - 1;
  return (
    <div data-slot="settings-actions" className={ACTIONS}>
      <Button
        type="button"
        disabled={others < 1}
        onClick={async () => {
          setNote(
            (await signOutOthers())
              ? "Signed out everywhere else."
              : "Can't reach the server. Try again when the connection is back.",
          );
          onDone();
        }}
      >
        Sign out of other computers
      </Button>
      <span className={TEXT.muted} role="status">
        {note ||
          (others < 1
            ? "This is the only one signed in."
            : `${plural(others, "other is", "others are")} signed in.`)}
      </span>
    </div>
  );
}

/** Where the choir reads the songs: the public songs page. */
function SongsPage({ shown }: { shown: boolean | undefined }) {
  const url = songsPageUrl();
  const [copied, setCopied] = useState(false);
  if (shown === undefined) return null;
  return (
    <section data-slot="settings-section" className={SECTION} aria-label="Songs page">
      <h3 className={H3}>Songs page</h3>
      {shown ? (
        <>
          <p className={TEXT.muted}>
            Anyone with this address can read this library's songs on a phone, without signing in,
            and filter them by collection. Signed in, they can add songs from there.
          </p>
          <div data-slot="settings-actions" className={ACTIONS}>
            <a
              className="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-accent text-sm"
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="songs-link"
            >
              {url}
            </a>
            <Button
              type="button"
              onClick={() => void navigator.clipboard.writeText(url).then(() => setCopied(true))}
            >
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
        </>
      ) : (
        <p className={TEXT.muted}>
          The songs page shows the church's account's songs, not this one's. Whoever runs the server
          chooses it (<code>songs-account</code>).
        </p>
      )}
    </section>
  );
}

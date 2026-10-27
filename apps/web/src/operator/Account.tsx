import { useEffect, useRef, useState } from "react";
import { Cloud, CloudOff, LogOut, RefreshCw } from "lucide-react";
import { account, isDesktop, onStatus, ownServer, signIn, signOut, syncNow, syncStatus, type SyncStatus } from "../sync.ts";
import { ICON, Popover } from "./ui.tsx";

/** The server the desktop app offers first: where the web version lives. */
const DEFAULT_SERVER = "https://bigclawdprojects.crabdance.com/presenter/";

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
      className="sign-in-form"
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
        <label className="field">
          <span>Server</span>
          <input type="url" required value={server} onChange={(e) => setServer(e.target.value)} />
        </label>
      )}
      <label className="field">
        <span>User name</span>
        <input autoComplete="username" required autoFocus value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="field">
        <span>Password</span>
        <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button type="submit" className="primary" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
    </form>
  );
}

/** The web version's first page: its library is on the server, under an account. */
export function SignInPage({ onDone }: { onDone(): void }) {
  return (
    <main className="sign-in-page">
      <div className="sign-in-card">
        <h1 className="wordmark">Presenter</h1>
        <p className="muted">Sign in to your church's library. Your songs, schedules and media are kept on the server and on this computer.</p>
        <SignInForm withServer={false} onDone={onDone} />
      </div>
    </main>
  );
}

const ago = (at: number) => {
  const s = Math.round((Date.now() - at) / 1000);
  return s < 60 ? "just now" : s < 3600 ? `${Math.round(s / 60)} min ago` : new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
};

/** The top bar's sync button, and its popover: who is signed in, the last sync, sign out. */
export function SyncButton() {
  const status = useSyncStatus();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const a = account();
  const { icon: Icon, label } =
    status.state === "synced" ? { icon: Cloud, label: "Synced" }
    : status.state === "syncing" ? { icon: RefreshCw, label: "Syncing…" }
    : status.state === "offline" ? { icon: CloudOff, label: "Offline" }
    : { icon: CloudOff, label: "Sync off" };
  return (
    <>
      <button
        type="button"
        ref={button}
        className={`bar-btn sync-btn ${status.state}`}
        aria-label={`Sync: ${label}`}
        aria-expanded={open}
        title={status.state === "offline" ? "Can't reach the server. Everything is kept on this computer and sent when the connection is back." : label}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon {...ICON} aria-hidden className={status.state === "syncing" ? "spin" : undefined} /> <span className="sync-label">{label}</span>
      </button>
      <Popover label="Sync" open={open} onClose={() => setOpen(false)} anchor={button}>
        <div className="popover-body">
          <section>
            <h3>Sync</h3>
            {a ? (
              <>
                <p>Signed in as <strong data-testid="account-name">{a.name}</strong>{isDesktop && <> at <code>{new URL(a.server).host}</code></>}</p>
                <p className="muted">
                  {status.state === "synced" ? `Everything is saved on the server. Last synced ${ago(status.at)}.`
                    : status.state === "offline" ? `Can't reach the server. ${status.waiting} ${status.waiting === 1 ? "change is" : "changes are"} kept on this computer and will be sent when the connection is back.`
                    : "Syncing…"}
                </p>
                <div className="field-row end">
                  <button type="button" onClick={() => void syncNow()}><RefreshCw {...ICON} aria-hidden /> Sync now</button>
                  <button type="button" onClick={() => void signOut().then(() => setOpen(false))}><LogOut {...ICON} aria-hidden /> Sign out</button>
                </div>
                {!isDesktop && <p className="muted">Signing out removes the library from this computer.</p>}
              </>
            ) : (
              <>
                <p className="muted">The library is only on this computer. Sign in to an account to keep it on a server and share it with your other computers.</p>
                <SignInForm withServer onDone={() => setOpen(false)} />
              </>
            )}
          </section>
        </div>
      </Popover>
    </>
  );
}

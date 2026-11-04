// The website's remote, signed in to the account and not told which computer:
// the account's computers with the remote on. One is gone to at once; more
// than one, it asks (and remembers the choice), so a phone at church never
// ends up on a laptop at home without saying. docs/remote.md.
import { Monitor } from "lucide-react";
import { useEffect, useState } from "react";

export interface Computer {
  session: string;
  name: string;
}

const CHOSEN = "presenter.remote.computer";
const remembered = () => {
  try {
    return localStorage.getItem(CHOSEN);
  } catch {
    return null;
  }
};
const remember = (session: string) => {
  try {
    localStorage.setItem(CHOSEN, session);
  } catch {}
};

/** This browser's sign-in to the account, if any. */
export function signInToken(): string | undefined {
  try {
    return (
      JSON.parse(localStorage.getItem("presenter.account") ?? "null") as { token?: string } | null
    )?.token;
  } catch {
    return undefined;
  }
}

/** The account's computers with the remote on, newest first; null when it couldn't ask. */
export async function listComputers(token: string): Promise<Computer[] | null> {
  const r = await fetch(new URL("api/remote/sessions", location.href), {
    headers: { Authorization: `Bearer ${token}` },
  }).catch(() => null);
  return r?.ok ? ((await r.json()) as { sessions: Computer[] }).sessions : null;
}

/** The account's computers when this page started: more than one, the top bar offers to switch. */
export const found: { computers: Computer[] } = { computers: [] };

/** Which to go to without asking: the only one, or the one chosen here before (when it's on). */
export function pick(computers: Computer[], choosing: boolean): Computer | undefined {
  if (choosing) return undefined;
  if (computers.length === 1) return computers[0];
  const before = remembered();
  return computers.find((c) => c.session === before);
}

/** Asks which computer (or says none has the remote on), asking the server again every few seconds. */
export function ChooseComputer({
  token,
  first,
  choosing,
  onChoose,
}: {
  token: string;
  first: Computer[];
  choosing: boolean;
  onChoose(c: Computer): void;
}) {
  const [computers, setComputers] = useState(first);
  useEffect(() => {
    const t = setInterval(
      () =>
        void listComputers(token).then((c) => {
          if (!c) return;
          setComputers(c);
          // none on before, and now just the one (or the one used before): gone to, as if it had been on
          const sure = pick(c, choosing);
          if (sure) onChoose(sure);
        }),
      5000,
    );
    return () => clearInterval(t);
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps
  const before = remembered();
  const choose = (c: Computer) => {
    remember(c.session);
    onChoose(c);
  };
  return (
    <div className="remote">
      <header className="top">
        <span className="wordmark">Presenter</span>
        <span className="eyebrow">Remote</span>
      </header>
      <main className="pair">
        <section className="panel pair-card" aria-label="Choose a computer">
          <h1 className="pair-title">
            {computers.length ? "Choose a computer" : "No computer has the remote on"}
          </h1>
          <p className="muted">
            {computers.length
              ? "These computers of the church's account have the remote on. This device controls the one you choose."
              : "Turn it on with Remote, in Presenter's top bar, on the computer presenting. This page finds it then."}
          </p>
          {computers.length > 0 && (
            <ul className="computers">
              {computers.map((c) => (
                <li key={c.session}>
                  <button type="button" onClick={() => choose(c)}>
                    <Monitor size={18} strokeWidth={1.75} aria-hidden />
                    <span className="computer-name">{c.name}</span>
                    {c.session === before && <span className="muted small">Last used</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}

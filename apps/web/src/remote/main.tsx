// The remote (docs/remote.md), as Presenter Companion serves it on the local
// network: pictures and videos come from the operator page, not a library here.
import { createRoot } from "react-dom/client";
import { setMediaSource } from "../platform.ts";
import { RemoteClient } from "./client.ts";
import { Remote } from "./Remote.tsx";
import "../slides.css";
import "./remote.css";

/**
 * The website's remote page (not the companion's, which is served at "/"), opened without saying which
 * computer: signed in to the account here, the computer presenting for it (the newest), found online.
 */
async function findSession() {
  if (location.pathname === "/" || new URLSearchParams(location.hash.slice(1)).get("session")) return;
  let token: string | undefined;
  try {
    token = (JSON.parse(localStorage.getItem("presenter.account") ?? "null") as { token?: string } | null)?.token;
  } catch {}
  if (!token) return;
  const r = await fetch(new URL("api/remote/sessions", location.href), { headers: { Authorization: `Bearer ${token}` } }).catch(() => null);
  const sessions = r?.ok ? ((await r.json()) as { sessions: { session: string }[] }).sessions : [];
  if (sessions[0]) history.replaceState(null, "", `#session=${sessions[0].session}`);
}

await findSession();
const root = createRoot(document.getElementById("root")!);
if (location.pathname !== "/" && !new URLSearchParams(location.hash.slice(1)).get("session"))
  // the website's page, not signed in, not told which computer
  root.render(
    <p className="banner" style={{ margin: 16 }}>
      Open the remote from the code on the presenting computer (its Remote button), or sign in to the church&apos;s account on this browser first.
    </p>,
  );
else {
  const client = new RemoteClient();
  setMediaSource((path) => client.file(path));
  root.render(<Remote client={client} />);
}

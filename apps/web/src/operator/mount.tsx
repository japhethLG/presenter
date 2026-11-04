// Starts the operator window (index.html) or the planner page (plan.html):
// the same window, the planner without Live.
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { account, isDesktop, onStatus } from "../sync.ts";
import { SignInPage } from "./Account.tsx";
import { App } from "./App.tsx";
import { followAppearance } from "./appearance.ts";
import { startOffline } from "../offline.ts";
import "../slides.css";
import "./operator.css";

/** The web version needs an account (its library is on the server); the desktop app works without one. */
function Root({ planner }: { planner: boolean }) {
  const [signedIn, setSignedIn] = useState(() => isDesktop || Boolean(account()));
  useEffect(() => onStatus((s) => s.state === "signed-out" && setSignedIn(false)), []);
  return signedIn ? (
    <App planner={planner} />
  ) : (
    <SignInPage planner={planner} onDone={() => setSignedIn(true)} />
  );
}

export function mount(planner: boolean) {
  followAppearance();
  startOffline();
  createRoot(document.getElementById("root")!).render(<Root planner={planner} />);
}

// The remote (docs/remote.md), as Presenter Companion serves it on the local
// network: pictures and videos come from the operator page, not a library here.
import { createRoot } from "react-dom/client";
import { setMediaSource } from "../shared/platform/platform.ts";
import { RemoteClient } from "./client.ts";
import { ChooseComputer, found, listComputers, pick, signInToken } from "./Computers.tsx";
import { Remote } from "./Remote.tsx";
import "../shared/slides/slides.css";
import "./remote.css";

const root = createRoot(document.getElementById("root")!);
const fragment = () => new URLSearchParams(location.hash.slice(1));

function start() {
  const client = new RemoteClient();
  setMediaSource((path) => client.file(path));
  root.render(<Remote client={client} />);
}

// the companion's page (at "/"), or the website's told which computer: that one
if (location.pathname === "/" || fragment().get("session")) start();
else {
  // the website's page, not told which computer: signed in to the account here, its computers with the remote on
  const token = signInToken();
  const computers = token ? await listComputers(token) : null;
  if (!token || !computers)
    root.render(
      <p className="banner" style={{ margin: 16 }}>
        Open the remote from the code on the presenting computer (its Remote button), or sign in to
        the church&apos;s account on this browser first.
      </p>,
    );
  else {
    found.computers = computers;
    const go = (session: string) => {
      history.replaceState(null, "", `#session=${session}`);
      start();
    };
    const choosing = fragment().has("choose");
    const sure = pick(computers, choosing);
    if (sure) go(sure.session);
    else
      root.render(
        <ChooseComputer
          token={token}
          first={computers}
          choosing={choosing}
          onChoose={(c) => go(c.session)}
        />,
      );
  }
}

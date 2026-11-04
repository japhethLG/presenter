// The remote (docs/remote.md), as Presenter Companion serves it on the local
// network: pictures and videos come from the operator page, not a library here.
import { createRoot } from "react-dom/client";
import { setMediaSource } from "../platform.ts";
import { RemoteClient } from "./client.ts";
import { Remote } from "./Remote.tsx";
import "../slides.css";
import "./remote.css";

const client = new RemoteClient();
setMediaSource((path) => client.file(path));
createRoot(document.getElementById("root")!).render(<Remote client={client} />);

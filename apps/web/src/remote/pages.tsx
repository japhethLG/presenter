// The remote's routes (src/router.tsx; docs/remote.md): the remote, and choosing one of the
// account's computers. Loaded with them: the remote's stylesheet. Pictures and videos come from
// the operator page, not a library here.
import { getRouteApi, Outlet } from "@tanstack/react-router";
import { useState } from "react";
import { account } from "../shared/data/account.ts";
import { setMediaSource } from "../shared/platform/platform.ts";
import { usePage } from "../shared/routing/page.ts";
import { ChooseComputer } from "./Computers.tsx";
import { RemoteClient } from "./client.ts";
import { Remote } from "./Remote.tsx";
import { Banner } from "./ui/Banner.tsx";
import "../styles/remote.css";

export function RemoteLayout() {
  usePage("remote", "remote-page");
  return <Outlet />;
}

const remote = getRouteApi("/remote/");
export function RemotePage() {
  const { view } = remote.useSearch();
  const navigate = remote.useNavigate();
  const [client] = useState(() => {
    const c = new RemoteClient();
    setMediaSource((path) => c.file(path));
    // who this device is, after #, to bookmark
    c.onAddress = (hash) => void navigate({ to: "/remote", search: true, hash, replace: true });
    return c;
  });
  return (
    <Remote
      client={client}
      speaker={view === "speaker"}
      setSpeaker={(on) =>
        void navigate({
          to: "/remote",
          search: on ? { view: "speaker" } : {},
          hash: true,
          replace: true,
        })
      }
    />
  );
}

const computers = getRouteApi("/remote/computers");
export function ComputersPage() {
  const { computers: first } = computers.useLoaderData();
  const { choose } = computers.useSearch();
  const navigate = computers.useNavigate();
  if (!first)
    return (
      <Banner style={{ margin: 16 }}>
        Can&apos;t reach the server to find the church&apos;s computers. Open the remote from the
        code on the presenting computer (its Remote button), or try again.
      </Banner>
    );
  return (
    <ChooseComputer
      token={account()?.token ?? ""}
      first={first}
      choosing={choose === true}
      onChoose={(c) =>
        void navigate({ to: "/remote", hash: `session=${c.session}`, replace: true })
      }
    />
  );
}

# The remote: design

Status: built in 0.26 (phases 1 to 4, but local HTTPS). Agreed 4 November 2026 (the remote may take anything live, from the
library too; anyone who has paired, or is signed in, may use it; a second, online
way in; tried on a real phone at church once the local remote is built). It replaces the desktop app's phone remote
(`apps/desktop/remote.js`), which is desktop-only, local-network-only, and
unaware of the account. Nothing here is built yet.

## What it is for

- **Anyone with access to the remote** can control the service from any device
  with a browser: a phone, a tablet, a laptop.
- **It controls only.** It edits nothing: not the library, the schedule or the
  settings. It can show anything the operator window shows: the schedule, the
  library, Preview and Live as they really look. It can preview anything, and
  take anything live.
- **The local network first.** The church's internet can't be relied on. The
  remote works over the local network by default, and goes through the
  account's server only when the local network isn't possible.
- **One remote for every screen.** On a phone: Live, big Previous and Next
  buttons, and tabs for the schedule, the library and Preview. On a tablet or
  laptop: the operator window's layout, without the editing.

## The parts

```mermaid
flowchart LR
  subgraph booth["The presenting computer"]
    op["Operator page<br/>(website or desktop app)"]
    comp["Presenter Companion<br/>remote listener on the LAN, port 7700<br/>(not its 127.0.0.1 server)"]
    out["Output window"]
    op <-->|"WebSocket on 127.0.0.1<br/>(as today)"| comp
    op -->|"live state"| out
  end
  phone["Remote<br/>phone, tablet or laptop"]
  server["Account server<br/>(online relay)"]
  phone <-->|"1. local network:<br/>http://192.168.x.x:7700"| comp
  phone <-.->|"2. fallback:<br/>https relay"| server
  op <-.->|"always connected<br/>when online"| server
```

- **The operator page is the source of truth.** It holds the library, the
  schedule and what's live. It answers the remote's requests and carries out
  its commands, as it does for its own buttons.
- **Presenter Companion hosts the local-network side**, so the remote works
  with the website as well as the desktop app. A browser page can't run a
  server; the companion is already on the presenting computer, for PowerPoint,
  Word and listening. The desktop app installs and starts it.
  - It's a separate listener on the local network, offering only the remote's
    routes. The companion's existing server stays on 127.0.0.1: it reaches
    PowerPoint, Word, the speech models and files, and must never be reachable
    from the network.
  - The companion is a relay: it passes messages between the remote and the
    operator page without reading them. The app's logic stays in the web code,
    which deploys often; the companion updates rarely.
- **The account server is the online relay**, for when the local network isn't
  possible. The operator page keeps a connection to it whenever it's online,
  so a remote that falls back finds the session already there.

## How a remote connects, and falls back

Browsers allow this in one direction only, and that decides the design:

- A page from the website (`https://…`) **can't reach the local network**: no
  requests, WebSockets or pictures from `http://192.168.x.x`. So it can't try
  the local network first, or even check whether it's there.
- A page from the companion (`http://192.168.x.x:7700`) **can reach the
  website's server**. So once loaded locally, the remote can fall back online,
  and switch back when the local network returns.

```mermaid
sequenceDiagram
  participant R as Remote
  participant C as Companion (LAN)
  participant S as Account server
  participant O as Operator page
  R->>C: scan the QR code: http://192.168.1.23:7700/#35;device=…
  C-->>R: the remote page (supplied by the operator page, same version)
  R->>C: hello (protocol version, device token)
  C->>O: relayed
  O-->>R: what's live, Preview, the schedule
  Note over R,C: the local network drops (Wi-Fi roams, sleeps)
  R->>S: same hello, same token, same session id
  S->>O: relayed (O already connected to S)
  O-->>R: carries on
  R-->>C: tries the local network again, every few seconds
  R->>C: back on the local network
```

- **The QR code points at the local page.** That's the default way in.
- **A second way in, online**, for a device that can't reach the computer at
  all: the church Wi-Fi keeps devices apart ("client isolation"), the
  computer is wired on another network, or a firewall blocks it. The remote
  panel shows a second QR code and link. It's also shown on its own when
  no device has connected locally after a while.
  - From the online page, "Try the local network" is only a link to tap: the
    page may open the local address but can't check it first.
- **The local page isn't a "secure" page** to the browser, so it can't be
  installed or reload offline. Bookmarking it works.
- **The way past this, later:** HTTPS on the local network with a real
  certificate, as Plex does: a name like `<id>.lan.<our domain>` that resolves
  to the computer's local address. Then a single page could try the local
  network first and fall back online. It needs a DNS service and certificates,
  so it's not the default.

## Who may connect: pairing

- **Signed in to the account: no pairing.** A device already signed in to the
  church's account (the website, the desktop app) opens the remote without
  scanning anything; its sign-in is its access.
- **Anyone else, once paired.** The remote panel in the operator window shows a
  QR code, and the same 6-digit code to type (0.26.3): a device that opens the
  remote's address unpaired is asked for it ("Pair this device"). Each code
  lets a device in for ten minutes (a new one every five); five wrong codes
  from one address shut it out for five minutes. Scanning it pairs the device: it gets its own device token, kept
  until removed, so a team member pairs once.
- **The token travels in the address** (after `#`), in the QR code and in the
  switch between local and online. The local page and the online page are
  different "origins" to the browser, so they can't share saved data, and a
  new local address after the router reassigns it is another origin again.
- **Both paths check the same token.** The operator page registers each paired
  device's token (as a hash) with the companion and with the server.
- **Paired devices are the account's**, one record each (the `remoteDevices`
  store, 0.26.5; before, one list in the settings, which two computers could
  overwrite: a pairing made on one lost when the other noted a "last seen",
  and that phone shut out). The first newer computer to see the old list moves
  it over.
- **Every paired device is listed** in the operator window, with **Remove**,
  in one list with the devices connected now (0.26.4): a green dot on this
  network (with its address), blue online, grey with when it was last seen.
  The panel's header says whether the remote is on and how many are
  connected; one address shows with a copy button (the others folded away),
  and the code with a countdown to the next.
- **A named address**, `presenter.local` over Bonjour, would keep the address
  steady where it works: iPhones and Macs, not reliably Android. It's a
  nice-to-have, not relied on.

## Which computer it controls

- **On the local network, the address picks the computer**: the phone reaches
  the companion of the computer it scanned.
- **On one computer, one operator page presents.** A browser tab and the
  desktop app can both be open and both connected to the companion. The
  companion relays to the presenting one: the one with the output window open,
  else the last to claim it. The others say "Another window is presenting",
  with **Take over**.
  - This also fixes a bug that exists without the remote: two operator tabs in
    one browser both drive the same output window today.
- **Online, the server lists the account's presenting computers** by name
  ("Booth PC"). A remote keeps the session it was paired through. Each session
  has an id that's the same on both paths, so falling back online keeps the
  same target.
- **Each computer has a name** (0.26.5): what the computer calls itself, as the
  companion reads it (the Mac's Computer Name, Windows' host name), renamed in
  the Remote panel ("Remotes see this computer as …"). The remote's top bar
  shows the computer it controls.
- **The website's remote, signed in, not told which computer** (no QR code):
  one computer with the remote on, it goes there; more than one, it asks
  ("Choose a computer", at `/remote/computers`) and remembers the choice; it
  goes straight back to it while that one is on. **Switch computer**, in its
  top bar, asks again (`/remote/computers?choose=true`). None on: it says so,
  and goes to one as soon as it's turned on. Signed out (0.28), it goes to the
  operator page's sign-in first (`/sign-in?redirect=/remote`), which comes
  back here after.
- **Its addresses** (0.28, routes of the site's one router, `src/router.tsx`;
  components in `src/remote/pages.tsx`): on the website, `/remote` (the
  remote, told its computer after `#`) and `/remote/computers`. On the local
  network the companion serves the page at `/` alone: the operator page gives
  it `index.html` marked as the companion's, and the router takes `/` there
  as `/remote`. What lets a device in stays after `#` (`#session=`,
  `#device=`, `#pair=`), which a browser never sends to a server. The speaker
  view is `?view=speaker`.

## What the remote shows, and how

- **It draws Preview and Live itself, from data**, with the same slide drawing
  as the output window, so it's sharp at any size and light on the network. It
  isn't a video stream.
- **It asks the operator page for what it needs, when it needs it.** It never
  copies the library. Examples:
  - the live state, which already carries everything a slide needs except
    media files;
  - the slides of an item;
  - a Bible chapter, or a search of songs or verses;
  - a media file, by its hash.
- **Media files:** on the local network from the operator page, through the
  companion; online from the server's file store, through a route the device
  token may read.
- **Edge cases to check:**
  - presentation slides drawn by LibreOffice or PowerPoint, sent as pictures;
  - the fonts themes use;
  - YouTube stills and players, which need the internet;
  - a live video, which the remote shows following the output, as Live's
    monitor does.

## What it can do

The operator's controls, without the editing:
- previous and next, Black, Clear, Logo, and Back. Previous and Next are
  disabled where they'd do nothing (0.29): the first slide of the schedule's
  first item, the last of its last, or the ends of an item that isn't in the
  schedule. The operator page works it out (`canStep` in `useLive.ts`) and
  sends it with Live; while the output's slideshow plays a presentation,
  both stay on, since a slide may have clicks left;
- Live's tabs;
- Preview anything, from the schedule or the library, and Go live;
- a live video's controls;
- alerts;
- a speaker view: the live slide, the next one, the clock.

**Commands can't go stale.** A command says what it was based on ("next, from
slide 3 of Amazing Grace"). If the operator has moved on since, it isn't
carried out, and the remote is told why and shown where things are now. Every
command is answered, done or not.

**Versions match.** The operator page gives the companion the remote page's
files, so the local remote is always the operator's version. Every hello
carries a protocol version; a mismatch says to reload.

## Phases

1. **One presenting window**: a browser lock, and the companion's choice
   between a browser tab and the desktop app. This fixes two windows fighting
   over the output. *The browser lock is done (0.25): operator/state/usePresenting.ts
   PRESENTING, a Web Lock; the others mirror Live from the presenting one's
   `operator` messages on the output channel, open History entries and all,
   and take over from there. The companion's choice comes with phase 2.*
2. **The local remote**: the companion's local-network listener, relaying to
   the operator page; pairing by QR code; the remote page, on phones and wide
   screens; Live, Preview, the schedule, the library, and the controls. It
   replaces `apps/desktop/remote.js`. *Done (0.26): apps/companion/remote.ts,
   operator/remote/useRemoteHost.ts, src/remote/. The companion relays to the
   page with its output open, else the last to claim it.*
3. **The online fallback**: the server relay, the switch both ways, the
   online way in, media from the server. *Done (0.26):
   apps/server/src/remote-relay.ts; the local page falls back online after two
   failed tries and looks at the local network every 5 s to go back; media
   goes through the relay from the operator page, as on the local network
   (the server's own file store isn't needed).*
4. **The rest**: alerts, the speaker view, `presenter.local`, and maybe local
   HTTPS. *Done (0.26), but local HTTPS: alerts and the stage display's
   message and countdown from the remote, the speaker view (Speaker, or
   `?view=speaker` in its address since 0.28), presenter.local (apps/companion/mdns.ts,
   answering only for that name). Local HTTPS needs a domain whose DNS a
   service of ours answers, and certificates for it: not built.*

## The page (0.26.2)

Laid out for the screen it's on (`src/remote/Remote.tsx`, Tailwind utilities): a
phone has a tab bar at the bottom (Live, Schedule, Library, Preview) and,
away from Live, a slim Live bar with Previous and Next; a tablet, or a phone
on its side, has Live beside Preview, the schedule and the library; a laptop
has the operator window's columns. Rows of the schedule and the library
preview with a tap, and go live with their play button (`live-item`). Checked
at 360, 390 and 430 wide, a phone on its side, tablets both ways, and 1280,
1440 and 1920: nothing wider than the screen.

## Testing

- The e2e can test the companion's relay on this computer with a "phone"
  browser context, and the online relay against the local API server: pairing,
  fallback and switching back, commands that went stale, two windows on one
  computer.
- These need a real phone at the church:
  - Wi-Fi that keeps devices apart, and wired networks;
  - Windows' firewall on a "Public" network, which blocks incoming
    connections even after the prompt is allowed;
  - whether `.local` names resolve.

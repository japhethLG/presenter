// presenter.local (docs/remote.md, phase 4): a name for this computer on the
// local network, so the remote can be opened at http://presenter.local:7700
// without its address (which the router may change). Multicast DNS, as
// Bonjour and Avahi do it, answering only for that one name, with this
// computer's address on the network. iPhones, iPads, Macs and Windows resolve
// such names; Android's browsers don't reliably, so the QR code keeps the
// address itself.
//
// Two computers answering for the same name: a device takes the first answer.
import type { RemoteInfo, Socket } from "node:dgram";
import dgram from "node:dgram";

/** A question of a query: a name, and the record type asked for (1: A, 255: any). */
export interface Question {
  name: string;
  type: number;
}

const GROUP = "224.0.0.251";
const MDNS_PORT = 5353;

/** A name's labels, lower case, from a DNS message (pointers followed); and where it ends. */
function readName(buf: Buffer, at: number): { name: string; end: number } | null {
  const labels: string[] = [];
  let end = -1;
  for (let jumps = 0; jumps < 20; jumps++) {
    const n = buf[at];
    if (n === undefined) return null;
    if (n === 0) return { name: labels.join(".").toLowerCase(), end: end < 0 ? at + 1 : end };
    if ((n & 0xc0) === 0xc0) {
      if (end < 0) end = at + 2;
      at = ((n & 0x3f) << 8) | buf[at + 1]!;
      continue;
    }
    labels.push(buf.toString("utf8", at + 1, at + 1 + n));
    at += 1 + n;
  }
  return null;
}

const encodeName = (name: string) =>
  Buffer.concat([
    ...name
      .split(".")
      .map((l) => Buffer.concat([Buffer.from([Buffer.byteLength(l)]), Buffer.from(l)])),
    Buffer.from([0]),
  ]);

/** The questions of a query: [{ name, type }]; null for a response or something else. */
export function questions(buf: Buffer): Question[] | null {
  if (buf.length < 12 || buf[2]! & 0x80) return null;
  const count = buf.readUInt16BE(4);
  const out: Question[] = [];
  let at = 12;
  for (let i = 0; i < count; i++) {
    const n = readName(buf, at);
    if (!n || n.end + 4 > buf.length) return out;
    out.push({ name: n.name, type: buf.readUInt16BE(n.end) });
    at = n.end + 4;
  }
  return out;
}

/** A response with an A record for `name` to `address`; `id` and the question echoed for a one-shot (legacy) query. */
export function answer(
  name: string,
  address: string,
  { id = 0, echo = false }: { id?: number; echo?: boolean } = {},
): Buffer {
  const head = Buffer.alloc(12);
  head.writeUInt16BE(id, 0);
  head.writeUInt16BE(0x8400, 2);
  head.writeUInt16BE(echo ? 1 : 0, 4);
  head.writeUInt16BE(1, 6);
  const encoded = encodeName(name);
  const question = echo ? Buffer.concat([encoded, Buffer.from([0, 1, 0, 1])]) : Buffer.alloc(0);
  const record = Buffer.alloc(10);
  record.writeUInt16BE(1, 0); // A
  record.writeUInt16BE(echo ? 1 : 0x8001, 2); // IN, the cache-flush bit on multicast
  record.writeUInt32BE(120, 4); // seconds to keep it
  record.writeUInt16BE(4, 8);
  return Buffer.concat([
    head,
    question,
    encoded,
    record,
    Buffer.from(address.split(".").map(Number)),
  ]);
}

/**
 * Answers for `<name>.local` with `address()` (this computer's, on the network). `port`
 * and `group`: the tests', else mDNS's own.
 */
export interface MdnsOptions {
  name?: string;
  /** This computer's address on the network, if it has one. */
  address: () => string | undefined;
  port?: number;
  group?: string;
  log?: (message: string) => void;
}

export function createMdns({
  name = "presenter",
  address,
  port = MDNS_PORT,
  group = GROUP,
  log = () => {},
}: MdnsOptions) {
  const full = `${name}.local`;
  let socket: Socket | null = null;
  const say = (
    to: Pick<RemoteInfo, "port" | "address"> = { port, address: group },
    opts?: { id?: number; echo?: boolean },
  ) => {
    const ip = address();
    if (!ip || !socket) return;
    socket.send(answer(full, ip, opts), to.port, to.address, () => {});
  };
  return {
    name: full,
    start: () =>
      new Promise<boolean>((resolve) => {
        // mDNS's port is shared (the system's own responder has it too): reuseAddr, as Node's mDNS libraries do
        // (reusePort isn't supported on a Mac)
        const s = dgram.createSocket({ type: "udp4", reuseAddr: true });
        s.on("error", (e) => {
          log(`presenter.local: ${e.message}`);
          s.close();
          socket = null;
          resolve(false);
        });
        s.on("message", (msg, from) => {
          const qs = questions(msg);
          if (!qs?.some((q) => q.name === full && (q.type === 1 || q.type === 255))) return;
          // a one-shot query (not from mDNS's port): answered to it, as asked; else to everyone
          if (from.port !== port) say(from, { id: msg.readUInt16BE(0), echo: true });
          else say();
        });
        s.bind(port, () => {
          try {
            s.addMembership(group);
            s.setMulticastTTL(255);
          } catch {}
          socket = s;
          // told once at the start, as mDNS does
          say();
          resolve(true);
        });
      }),
    stop() {
      socket?.close();
      socket = null;
    },
  };
}

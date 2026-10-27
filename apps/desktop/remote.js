// The phone remote: a small HTTP server on the local network, on only while
// the operator has it switched on, guarded by a 4-digit PIN. Phones load the
// remote page, follow the live state as server-sent events, and send
// commands back, which the operator window carries out.
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("./remote.html", import.meta.url));

export function createRemote({ onCommand }) {
  let server = null;
  let pin = "";
  let state = {};
  const listeners = new Set();

  const allowed = (url) => url.searchParams.get("pin") === pin;

  function handle(req, res) {
    const url = new URL(req.url, "http://remote");
    if (req.method === "GET" && url.pathname === "/") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      return res.end(page);
    }
    if (!allowed(url)) {
      res.writeHead(403, { "content-type": "text/plain" });
      return res.end("wrong PIN");
    }
    if (req.method === "GET" && url.pathname === "/events") {
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" });
      res.write(`data: ${JSON.stringify(state)}\n\n`);
      listeners.add(res);
      req.on("close", () => listeners.delete(res));
      return;
    }
    if (req.method === "POST" && url.pathname === "/command") {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        try {
          const cmd = JSON.parse(body);
          if (!["next", "prev", "black", "clear", "logo", "go"].includes(cmd.cmd)) throw new Error("unknown command");
          onCommand(cmd);
          res.writeHead(204).end();
        } catch (e) {
          res.writeHead(400, { "content-type": "text/plain" }).end(String(e.message));
        }
      });
      return;
    }
    res.writeHead(404).end();
  }

  /** The addresses phones on the same network can use. */
  function addresses(port) {
    const ips = Object.values(networkInterfaces())
      .flat()
      .filter((i) => i && i.family === "IPv4" && !i.internal)
      .map((i) => i.address);
    return (ips.length ? ips : ["127.0.0.1"]).map((ip) => `http://${ip}:${port}/?pin=${pin}`);
  }

  return {
    /** host: "0.0.0.0" for phones on the network; the tests use 127.0.0.1 (no firewall prompt). */
    async start(port, host = "0.0.0.0") {
      if (server) return this.status();
      pin = String(Math.floor(1000 + Math.random() * 9000));
      server = createServer(handle);
      await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, host, resolve);
      });
      return this.status();
    },
    async stop() {
      for (const res of listeners) res.end();
      listeners.clear();
      if (server) await new Promise((resolve) => server.close(resolve));
      server = null;
      return this.status();
    },
    status() {
      if (!server) return { on: false };
      const port = server.address().port;
      return { on: true, pin, port, urls: addresses(port) };
    },
    publish(next) {
      // the operator window publishes on every redraw; phones hear only changes
      if (JSON.stringify(next) === JSON.stringify(state)) return;
      state = next;
      for (const res of listeners) res.write(`data: ${JSON.stringify(state)}\n\n`);
    },
  };
}

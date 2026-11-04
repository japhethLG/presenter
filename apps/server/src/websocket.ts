// A minimal WebSocket server side (RFC 6455): enough for the relays, which pass whole text and
// binary messages and answer pings. No extensions, no compression.
import { createHash } from "node:crypto";
import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";

/** Past this, a message is refused (a picture or video for a remote is the biggest). */
const MAX_MESSAGE = 64 << 20;
/** A quiet connection is kept open through proxies by a ping now and then. */
const PING_MS = 25_000;

const OPCODE = { continuation: 0, text: 1, binary: 2, close: 8, ping: 9, pong: 10 } as const;

export interface WebSocketConnection {
  text(s: string): void;
  binary(b: Buffer): void;
  close(): void;
}

/** Completes the upgrade handshake for a WebSocket request. */
function handshake(req: IncomingMessage, socket: Duplex) {
  const accept = createHash("sha1")
    .update(`${req.headers["sec-websocket-key"]}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
    .digest("base64");
  socket.write(
    `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`,
  );
}

/**
 * Accepts a WebSocket request: `onMessage` gets each whole message (text as a string, binary as a
 * Buffer), `onClose` the end of the connection.
 */
export function acceptWebSocket(
  req: IncomingMessage,
  socket: Duplex,
  onMessage: (data: string | Buffer) => void,
  onClose: () => void,
): WebSocketConnection {
  handshake(req, socket);
  let buffer = Buffer.alloc(0);
  let parts: Buffer[] = [];
  let text = false;
  let size = 0;

  const frame = (opcode: number, payload: Buffer) => {
    const n = payload.length;
    let head: Buffer;
    if (n < 126) {
      head = Buffer.from([0x80 | opcode, n]);
    } else if (n < 65536) {
      head = Buffer.from([0x80 | opcode, 126, n >> 8, n & 255]);
    } else {
      head = Buffer.concat([Buffer.from([0x80 | opcode, 127]), Buffer.alloc(8)]);
      head.writeBigUInt64BE(BigInt(n), 2);
    }
    if (!socket.destroyed) socket.write(Buffer.concat([head, payload]));
  };

  socket.on("data", (chunk: Buffer) => {
    buffer = Buffer.concat([buffer, chunk]);
    for (;;) {
      if (buffer.length < 2) return;
      const fin = buffer[0]! & 0x80;
      const opcode = buffer[0]! & 0x0f;
      const masked = buffer[1]! & 0x80;
      let length = buffer[1]! & 0x7f;
      let at = 2;
      if (length === 126) {
        if (buffer.length < 4) return;
        length = buffer.readUInt16BE(2);
        at = 4;
      } else if (length === 127) {
        if (buffer.length < 10) return;
        length = Number(buffer.readBigUInt64BE(2));
        at = 10;
      }
      if (length > MAX_MESSAGE || size + length > MAX_MESSAGE) {
        socket.destroy();
        return;
      }
      const mask = masked ? buffer.subarray(at, at + 4) : null;
      if (masked) at += 4;
      if (buffer.length < at + length) return;
      const payload = Buffer.from(buffer.subarray(at, at + length));
      if (mask) for (let i = 0; i < payload.length; i++) payload[i]! ^= mask[i & 3]!;
      buffer = buffer.subarray(at + length);
      if (opcode === OPCODE.close) {
        socket.end();
        return;
      }
      if (opcode === OPCODE.ping) frame(OPCODE.pong, payload);
      if (opcode === OPCODE.text || opcode === OPCODE.binary || opcode === OPCODE.continuation) {
        if (opcode !== OPCODE.continuation) {
          parts = [];
          text = opcode === OPCODE.text;
          size = 0;
        }
        parts.push(payload);
        size += payload.length;
        if (fin) {
          const whole = Buffer.concat(parts);
          parts = [];
          size = 0;
          onMessage(text ? whole.toString("utf8") : whole);
        }
      }
    }
  });
  socket.on("close", onClose);
  socket.on("error", () => socket.destroy());
  const ping = setInterval(() => frame(OPCODE.ping, Buffer.alloc(0)), PING_MS);
  socket.on("close", () => clearInterval(ping));

  return {
    text: (s) => frame(OPCODE.text, Buffer.from(s, "utf8")),
    binary: (b) => frame(OPCODE.binary, b),
    close: () => socket.end(),
  };
}

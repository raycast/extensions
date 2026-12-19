import crypto from "node:crypto";
import dgram from "node:dgram";
import os from "node:os";
import { logger } from "@chrismessina/raycast-logger";
import { UDP_KEY } from "tuyapi/lib/config";
import { MessageParser } from "tuyapi/lib/message-parser";

/**
 * Finds the heater on the LAN. A protocol 3.5 heater doesn't announce itself: it answers a REQ_DEVINFO broadcast on
 * UDP 7000 within about 100 ms. Pure Node, no @raycast/api. Never logs an IP address, the device ID or a key.
 */

const log = logger.child("[discovery]");

export const DISCOVERY_PORT = 7000;
const REQ_DEVINFO = 0x25;

export interface UdpSocket {
  bind(options: { port?: number; address?: string }, cb?: () => void): unknown;
  setBroadcast(flag: boolean): void;
  send(msg: Buffer, port: number, address: string, cb?: (error: Error | null) => void): void;
  on(event: "message", cb: (msg: Buffer, rinfo: { address: string }) => void): unknown;
  on(event: "error", cb: (error: Error) => void): unknown;
  close(): void;
}

export interface NetInterface {
  address: string;
  netmask: string;
}

export interface DiscoverOptions {
  timeoutMs?: number;
  resendMs?: number;
  /** Injected by tests so they never touch the real network. */
  createSocket?: () => UdpSocket;
  interfaces?: () => NetInterface[];
}

export interface DiscoveredHeater {
  ip: string;
  version: string;
}

/** The verified 3.5 request: an 18-byte header, then AES-128-GCM iv + ciphertext + tag, then the 00009966 suffix. */
export function buildDiscoveryRequest(localIp: string): Buffer {
  const payload = Buffer.from(JSON.stringify({ from: "app", ip: localIp }));
  const h = Buffer.alloc(18);
  h.writeUInt32BE(0x6699, 0);
  h.writeUInt16BE(0, 4);
  h.writeUInt32BE(0, 6);
  h.writeUInt32BE(REQ_DEVINFO, 10);
  // iv + payload + tag. The suffix is not counted.
  h.writeUInt32BE(12 + payload.length + 16, 14);
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-128-gcm", UDP_KEY, iv);
  c.setAAD(h.subarray(4));
  const ct = Buffer.concat([c.update(payload), c.final()]);
  return Buffer.concat([h, iv, ct, c.getAuthTag(), Buffer.from("00009966", "hex")]);
}

const toUint = (ip: string) => ip.split(".").reduce((n, part) => ((n << 8) | Number(part)) >>> 0, 0);
const fromUint = (n: number) => [24, 16, 8, 0].map((shift) => (n >>> shift) & 255).join(".");

/** address | ~netmask */
export function broadcastAddress(address: string, netmask: string): string {
  return fromUint((toUint(address) | ~toUint(netmask)) >>> 0);
}

function localInterfaces(): NetInterface[] {
  return Object.values(os.networkInterfaces())
    .flat()
    .flatMap((i) =>
      i && (i.family === "IPv4" || (i.family as unknown) === 4) && !i.internal
        ? [{ address: i.address, netmask: i.netmask }]
        : [],
    );
}

function defaultSocket(): UdpSocket {
  // reuseAddr so a Tuya app or another launch can share port 7000. Not reusePort: macOS answers ENOTSUP.
  return dgram.createSocket({ type: "udp4", reuseAddr: true });
}

/** A fixed string such as "EADDRINUSE". A raw socket error's message can carry an IP address, so it is never logged. */
function socketErrorCode(e: unknown): string {
  const code = typeof e === "object" && e !== null ? (e as { code?: unknown }).code : undefined;
  return typeof code === "string" && /^[A-Z_]+$/.test(code) ? code : "unexpected";
}

/**
 * The parser returns an object when the decrypted bytes are pure JSON, as in the heater's own reply. A packet built
 * with tuyapi's encoder keeps a version header in front of the JSON and comes back as a Buffer, so parse from the
 * first brace.
 */
function payloadObject(payload: unknown): Record<string, unknown> | undefined {
  if (Buffer.isBuffer(payload) || typeof payload === "string") {
    const text = payload.toString();
    const start = text.indexOf("{");
    if (start === -1) return undefined;
    try {
      payload = JSON.parse(text.slice(start));
    } catch {
      return undefined;
    }
  }
  return typeof payload === "object" && payload !== null ? (payload as Record<string, unknown>) : undefined;
}

/** Resolves the heater's address, or undefined when nothing answers before the timeout. Never rejects. */
export function discoverHeater(deviceId: string, opts: DiscoverOptions = {}): Promise<DiscoveredHeater | undefined> {
  const { timeoutMs = 3000, resendMs = 1000, createSocket = defaultSocket, interfaces = localInterfaces } = opts;
  const started = performance.now();
  const ifaces = interfaces();
  log.debug("Discovery started", { interfaces: ifaces.length, timeoutMs });
  if (ifaces.length === 0) {
    log.warn("Discovery found no network interface to search");
    return Promise.resolve(undefined);
  }
  const ownAddresses = new Set(ifaces.map((i) => i.address));
  const parser = new MessageParser({ key: UDP_KEY, version: "3.5" });

  return new Promise((resolve) => {
    const sockets: UdpSocket[] = [];
    const closed = new Set<UdpSocket>();
    const ready: { socket: UdpSocket; iface: NetInterface }[] = [];
    let done = false;

    const close = (socket: UdpSocket) => {
      if (closed.has(socket)) return;
      closed.add(socket);
      try {
        socket.close();
      } catch {
        // Already closed by the runtime.
      }
    };

    const finish = (result: DiscoveredHeater | undefined) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      clearInterval(resend);
      for (const socket of sockets) close(socket);
      const elapsedMs = performance.now() - started;
      if (result) log.debug("Heater found", { elapsedMs, version: result.version });
      else log.warn("Heater not found", { elapsedMs });
      resolve(result);
    };

    const onMessage = (msg: Buffer, rinfo: { address: string }) => {
      if (done || ownAddresses.has(rinfo.address)) return;
      let packets;
      try {
        packets = parser.parse(msg);
      } catch {
        return;
      }
      for (const packet of packets) {
        const payload = payloadObject(packet.payload);
        if (!payload) continue;
        const { gwId, ip, version } = payload;
        if (gwId !== deviceId) continue;
        const address = typeof ip === "string" && ip ? ip : rinfo.address;
        finish({ ip: address, version: typeof version === "string" ? version : "" });
        return;
      }
    };

    const open = (setup: (socket: UdpSocket) => void) => {
      const socket = createSocket();
      sockets.push(socket);
      socket.on("error", (e) => {
        log.warn("Discovery socket error", { code: socketErrorCode(e) });
        close(socket);
      });
      socket.on("message", onMessage);
      setup(socket);
    };

    const sendFrom = ({ socket, iface }: { socket: UdpSocket; iface: NetInterface }) => {
      if (closed.has(socket)) return;
      const to = broadcastAddress(iface.address, iface.netmask);
      try {
        socket.send(buildDiscoveryRequest(iface.address), DISCOVERY_PORT, to, (e) => {
          if (e) log.warn("Discovery send failed", { code: socketErrorCode(e) });
        });
      } catch (e) {
        log.warn("Discovery send failed", { code: socketErrorCode(e) });
      }
    };
    const broadcast = () => ready.forEach(sendFrom);

    const timer = setTimeout(() => finish(undefined), timeoutMs);
    const resend = setInterval(broadcast, resendMs);

    // The heater answers on 7000; this listener hears it whichever interface it arrives on.
    open((socket) => socket.bind({ port: DISCOVERY_PORT }));
    for (const iface of ifaces) {
      open((socket) =>
        socket.bind({ address: iface.address, port: 0 }, () => {
          if (done || closed.has(socket)) return;
          try {
            socket.setBroadcast(true);
          } catch (e) {
            log.warn("Discovery socket error", { code: socketErrorCode(e) });
            close(socket);
            return;
          }
          const entry = { socket, iface };
          ready.push(entry);
          sendFrom(entry);
        }),
      );
    }
  });
}

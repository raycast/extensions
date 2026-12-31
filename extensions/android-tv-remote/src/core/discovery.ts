import { execFile, spawn } from "node:child_process";
import dgram from "node:dgram";
import net from "node:net";
import os from "node:os";
import tls from "node:tls";
import { promisify } from "node:util";
import { CastV2Client } from "../protocols/cast-v2/cast-client";
import { computeCertSha256Hex } from "../protocols/remote-v2/cert-gen";

const execFileAsync = promisify(execFile);

export class LocalNetworkPermissionError extends Error {
  constructor(
    message = "macOS Local Network Privacy is blocking Raycast from reaching devices on your Wi-Fi/LAN. Enable Raycast in System Settings → Privacy & Security → Local Network."
  ) {
    super(message);
    this.name = "LocalNetworkPermissionError";
  }
}

export interface DiscoveredTvCandidate {
  /** Stable merge key (`bt:<mac>`, `cast:<uuid>`, `cert:<sha>`, or `ip:<addr>`) */
  key: string;
  name: string;
  ip: string;
  model?: string;
  btMac?: string;
  castUuid?: string;
  remotePort: number;
  pairingPort: number;
  castPort: number;
  hasRemoteV2: boolean;
  hasCastV2: boolean;
}

function unescapeDnsSdString(raw: string): string {
  return raw
    .replace(/\\(\d{3})/g, (_, dec: string) => String.fromCharCode(parseInt(dec, 10)))
    .replace(/\\(.)/g, "$1")
    .trim();
}

function parseTxtLine(line: string): Record<string, string> {
  const out: Record<string, string> = {};
  const tokens = line.trim().split(/\s+/);
  for (const tok of tokens) {
    const clean = unescapeDnsSdString(tok);
    const eq = clean.indexOf("=");
    if (eq > 0) {
      out[clean.slice(0, eq)] = clean.slice(eq + 1);
    }
  }
  return out;
}

/**
 * Runs `/usr/bin/dns-sd -t <seconds> ...` so `dns-sd` exits cleanly via `exit(0)` and flushes
 * its C stdio buffer when writing to a Node pipe (killing `dns-sd` without `-t` loses buffered stdout!).
 */
function runDnsSdClean(args: string[], timeoutSeconds = 1): Promise<string> {
  const sec = Math.max(1, Math.ceil(timeoutSeconds));
  const fullArgs = ["-t", String(sec), ...args];

  return new Promise((resolve) => {
    let stdout = "";
    let proc: ReturnType<typeof spawn> | null = null;
    try {
      proc = spawn("/usr/bin/dns-sd", fullArgs, { stdio: ["ignore", "pipe", "pipe"] });
    } catch {
      resolve("");
      return;
    }

    const hardKillTimer = setTimeout(
      () => {
        proc?.kill("SIGTERM");
      },
      (sec + 1) * 1000 + 300
    );

    proc.stdout?.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
    });

    proc.on("error", () => {
      clearTimeout(hardKillTimer);
      resolve(stdout);
    });

    proc.on("close", () => {
      clearTimeout(hardKillTimer);
      resolve(stdout);
    });
  });
}

interface RawMdnsServiceHit {
  instanceName: string;
  serviceType: "_androidtvremote2._tcp" | "_googlecast._tcp";
  hostname?: string;
  ip?: string;
  port?: number;
  txt: Record<string, string>;
}

async function browseViaMacDnsSd(
  serviceType: "_androidtvremote2._tcp" | "_googlecast._tcp",
  timeoutSec = 2
): Promise<RawMdnsServiceHit[]> {
  const browseOut = await runDnsSdClean(["-B", serviceType, "local."], timeoutSec);
  if (!browseOut || browseOut.includes("-65563")) {
    return [];
  }

  const instances = new Set<string>();
  for (const line of browseOut.split("\n")) {
    const m = line.match(/\sAdd\s+\d+\s+\d+\s+\S+\s+\S+\s+(.+)$/);
    if (m?.[1]) {
      instances.add(m[1].trim());
    }
  }

  const hits = await Promise.all(
    Array.from(instances).map(async (inst): Promise<RawMdnsServiceHit | null> => {
      const lookupOut = await runDnsSdClean(["-L", inst, serviceType, "local."], 1);
      const reachMatch = lookupOut.match(/can be reached at\s+([^\s:]+):(\d+)/);
      if (!reachMatch) return null;

      const hostname = unescapeDnsSdString(reachMatch[1]);
      const port = parseInt(reachMatch[2], 10);
      let txt: Record<string, string> = {};
      for (const line of lookupOut.split("\n")) {
        if (line.includes("=")) {
          txt = { ...txt, ...parseTxtLine(line) };
        }
      }

      const addrOut = await runDnsSdClean(["-G", "v4", hostname], 1);
      let ip: string | undefined;
      for (const line of addrOut.split("\n")) {
        const ipMatch = line.match(/\b(\d{1,3}(?:\.\d{1,3}){3})\b/);
        if (ipMatch?.[1] && !ipMatch[1].startsWith("169.254.") && ipMatch[1] !== "0.0.0.0") {
          ip = ipMatch[1];
          break;
        }
      }
      if (!ip) return null;

      return {
        instanceName: unescapeDnsSdString(inst),
        serviceType,
        hostname,
        ip,
        port,
        txt,
      };
    })
  );

  return hits.filter((h): h is RawMdnsServiceHit => h !== null);
}

// ============================================================================
// Pure-TS RFC 6762 Ephemeral Unicast-Response (`QU`) mDNS Query
// Binds ephemeral UDP port 0 so it never collides (`EADDRINUSE`) with macOS mDNSResponder!
// ============================================================================

function encodeDnsName(name: string): Buffer {
  const labels = name.replace(/\.$/, "").split(".");
  const parts: Buffer[] = [];
  for (const l of labels) {
    const b = Buffer.from(l, "utf8");
    parts.push(Buffer.from([b.length]), b);
  }
  parts.push(Buffer.from([0x00]));
  return Buffer.concat(parts);
}

function readDnsName(msg: Buffer, startOffset: number): { name: string; nextOffset: number } {
  const labels: string[] = [];
  let offset = startOffset;
  let jumped = false;
  let nextOffset = startOffset;
  let hops = 0;

  while (offset < msg.length && hops++ < 32) {
    const len = msg[offset];
    if (len === 0) {
      if (!jumped) nextOffset = offset + 1;
      break;
    }
    if ((len & 0xc0) === 0xc0) {
      if (offset + 1 >= msg.length) break;
      const ptr = ((len & 0x3f) << 8) | msg[offset + 1];
      if (!jumped) nextOffset = offset + 2;
      jumped = true;
      offset = ptr;
      continue;
    }
    offset++;
    if (offset + len > msg.length) break;
    labels.push(msg.subarray(offset, offset + len).toString("utf8"));
    offset += len;
    if (!jumped) nextOffset = offset;
  }

  return { name: labels.join("."), nextOffset };
}

function buildMdnsPtrQuery(services: string[], unicastResponse = true): Buffer {
  const header = Buffer.alloc(12);
  header.writeUInt16BE(0, 0);
  header.writeUInt16BE(0, 2);
  header.writeUInt16BE(services.length, 4);

  const qclass = unicastResponse ? 0x8001 : 0x0001; // 0x8001 sets RFC 6762 QU (unicast response) bit
  const questions = services.map((svc) => {
    const qname = encodeDnsName(svc);
    const tail = Buffer.alloc(4);
    tail.writeUInt16BE(12, 0); // PTR
    tail.writeUInt16BE(qclass, 2);
    return Buffer.concat([qname, tail]);
  });

  return Buffer.concat([header, ...questions]);
}

async function browseViaUdpMdnsUnicast(timeoutMs = 1200): Promise<RawMdnsServiceHit[]> {
  return new Promise((resolve) => {
    const ptrTargets = new Map<string, "_androidtvremote2._tcp" | "_googlecast._tcp">();
    const srvRecords = new Map<string, { port: number; targetHost: string }>();
    const txtRecords = new Map<string, Record<string, string>>();
    const aRecords = new Map<string, string>();
    const senderIps = new Map<string, string>();

    let sock: dgram.Socket | null = null;
    try {
      sock = dgram.createSocket({ type: "udp4" });
    } catch {
      resolve([]);
      return;
    }

    const finish = () => {
      try {
        sock?.close();
      } catch {
        // Ignore
      }
      const hits: RawMdnsServiceHit[] = [];
      for (const [fullInst, svcType] of ptrTargets.entries()) {
        const srv = srvRecords.get(fullInst);
        const ip = (srv ? aRecords.get(srv.targetHost.toLowerCase()) : undefined) ?? senderIps.get(fullInst);
        if (!ip) continue;
        const prefix = `.${svcType}.local`;
        const instName = fullInst.endsWith(prefix) ? fullInst.slice(0, -prefix.length) : fullInst;
        hits.push({
          instanceName: instName,
          serviceType: svcType,
          hostname: srv?.targetHost,
          ip,
          port: srv?.port ?? (svcType === "_androidtvremote2._tcp" ? 6466 : 8009),
          txt: txtRecords.get(fullInst) ?? {},
        });
      }
      resolve(hits);
    };

    const timer = setTimeout(finish, timeoutMs);

    sock.on("message", (msg: Buffer, rinfo: dgram.RemoteInfo) => {
      if (msg.length < 12) return;
      const qdCount = msg.readUInt16BE(4);
      const anCount = msg.readUInt16BE(6);
      const nsCount = msg.readUInt16BE(8);
      const arCount = msg.readUInt16BE(10);

      let offset = 12;
      for (let i = 0; i < qdCount && offset < msg.length; i++) {
        offset = readDnsName(msg, offset).nextOffset + 4;
      }

      const totalRr = anCount + nsCount + arCount;
      for (let i = 0; i < totalRr && offset + 10 <= msg.length; i++) {
        const nameRes = readDnsName(msg, offset);
        offset = nameRes.nextOffset;
        if (offset + 10 > msg.length) break;

        const rtype = msg.readUInt16BE(offset);
        const rdLength = msg.readUInt16BE(offset + 8);
        offset += 10;
        if (offset + rdLength > msg.length) break;

        const rdataOffset = offset;
        offset += rdLength;

        if (rtype === 12) {
          const target = readDnsName(msg, rdataOffset).name;
          senderIps.set(target, rinfo.address);
          if (nameRes.name.startsWith("_androidtvremote2._tcp")) {
            ptrTargets.set(target, "_androidtvremote2._tcp");
          } else if (nameRes.name.startsWith("_googlecast._tcp")) {
            ptrTargets.set(target, "_googlecast._tcp");
          }
        } else if (rtype === 33 && rdLength >= 6) {
          const port = msg.readUInt16BE(rdataOffset + 4);
          const targetHost = readDnsName(msg, rdataOffset + 6).name;
          srvRecords.set(nameRes.name, { port, targetHost });
        } else if (rtype === 16) {
          const txt: Record<string, string> = txtRecords.get(nameRes.name) ?? {};
          let p = rdataOffset;
          while (p < rdataOffset + rdLength) {
            const slen = msg[p++];
            if (p + slen > rdataOffset + rdLength) break;
            const kv = msg.subarray(p, p + slen).toString("utf8");
            p += slen;
            const eq = kv.indexOf("=");
            if (eq > 0) txt[kv.slice(0, eq)] = kv.slice(eq + 1);
          }
          txtRecords.set(nameRes.name, txt);
        } else if (rtype === 1 && rdLength === 4) {
          const ip = `${msg[rdataOffset]}.${msg[rdataOffset + 1]}.${msg[rdataOffset + 2]}.${msg[rdataOffset + 3]}`;
          aRecords.set(nameRes.name.toLowerCase(), ip);
        }
      }
    });

    sock.on("error", () => {
      clearTimeout(timer);
      finish();
    });

    sock.bind(0, () => {
      const quQuery = buildMdnsPtrQuery(["_androidtvremote2._tcp.local", "_googlecast._tcp.local"], true);
      sock?.send(quQuery, 5353, "224.0.0.251");
      setTimeout(() => {
        try {
          sock?.send(quQuery, 5353, "224.0.0.251");
        } catch {
          // Ignore second burst failure
        }
      }, 300);
    });
  });
}

// ============================================================================
// Layer 3: Active Subnet & ARP Unicast Port Scanner (Works When Router Blocks mDNS!)
// Also deterministically detects macOS 15 Sequoia Local Network Privacy (TCC) blocks.
// ============================================================================

function getLocalIpv4Subnets(): Array<{ selfIp: string; prefix24: string }> {
  const out: Array<{ selfIp: string; prefix24: string }> = [];
  const seen = new Set<string>();
  const ifaces = os.networkInterfaces();

  for (const [name, list] of Object.entries(ifaces)) {
    if (name.startsWith("utun") || name.startsWith("llw") || name.startsWith("awdl")) continue;
    for (const info of list ?? []) {
      if (info.family === "IPv4" && !info.internal && !info.address.startsWith("169.254.")) {
        const parts = info.address.split(".");
        if (parts.length === 4) {
          const prefix24 = `${parts[0]}.${parts[1]}.${parts[2]}`;
          if (!seen.has(prefix24)) {
            seen.add(prefix24);
            out.push({ selfIp: info.address, prefix24 });
          }
        }
      }
    }
  }
  return out;
}

async function getArpNeighborIps(): Promise<string[]> {
  try {
    const { stdout } = await execFileAsync("/usr/sbin/arp", ["-an"], { timeout: 900 });
    const ips: string[] = [];
    for (const line of stdout.split("\n")) {
      if (line.includes("incomplete") || line.includes("ff:ff:ff:ff:ff:ff")) continue;
      const m = line.match(/\((\d{1,3}(?:\.\d{1,3}){3})\)\s+at\s+([0-9a-fA-F:]+)/);
      if (m?.[1] && !m[1].startsWith("224.") && !m[1].endsWith(".255")) {
        ips.push(m[1]);
      }
    }
    return ips;
  } catch {
    return [];
  }
}

function quickTcpCheck(ip: string, port: number, timeoutMs = 420): Promise<{ open: boolean; errorCode?: string }> {
  return new Promise((resolve) => {
    let settled = false;
    const sock = net.connect({ host: ip, port });
    const finish = (open: boolean, errorCode?: string) => {
      if (settled) return;
      settled = true;
      sock.destroy();
      resolve({ open, errorCode });
    };

    sock.setTimeout(timeoutMs, () => finish(false));
    sock.once("connect", () => finish(true));
    sock.once("error", (err: NodeJS.ErrnoException) => finish(false, err.code));
  });
}

async function fetchFriendlyDeviceMetadata(ip: string): Promise<{ name?: string; model?: string; castUuid?: string }> {
  // Try Chromecast / Google TV local eureka_info or DIAL device-desc.xml on port 8008
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 650);
    const res = await fetch(`http://${ip}:8008/setup/eureka_info?params=name,device_info`, { signal: ctrl.signal });
    clearTimeout(timer);
    if (res.ok) {
      const data = (await res.json()) as {
        name?: string;
        ssdp_udn?: string;
        device_info?: { model_name?: string };
      };
      if (data.name) {
        return {
          name: data.name,
          model: data.device_info?.model_name,
          castUuid: data.ssdp_udn?.replace(/^uuid:/i, ""),
        };
      }
    }
  } catch {
    // Try XML device description next
  }

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 650);
    const res = await fetch(`http://${ip}:8008/ssdp/device-desc.xml`, { signal: ctrl.signal });
    clearTimeout(timer);
    if (res.ok) {
      const xml = await res.text();
      const fn = xml.match(/<friendlyName>([^<]+)<\/friendlyName>/i)?.[1]?.trim();
      const md = xml.match(/<modelName>([^<]+)<\/modelName>/i)?.[1]?.trim();
      const udn = xml.match(/<UDN>uuid:([^<]+)<\/UDN>/i)?.[1]?.trim();
      return { name: fn, model: md, castUuid: udn };
    }
  } catch {
    // Ignore
  }

  return {};
}

async function scanLocalSubnetFallback(): Promise<DiscoveredTvCandidate[]> {
  const subnets = getLocalIpv4Subnets();
  const arpIps = await getArpNeighborIps();

  // First check if macOS Sequoia Local Network Privacy (TCC) is blocking LAN sockets!
  if (arpIps.length > 0) {
    const testIp = arpIps[0];
    const probe = await quickTcpCheck(testIp, 6466, 350);
    if (probe.errorCode === "EHOSTUNREACH" || probe.errorCode === "EPERM" || probe.errorCode === "EACCES") {
      // Double-verify against a second ARP entry or port 80 on gateway so we never false-positive!
      const secondIp = arpIps[1] ?? testIp;
      const probe2 = await quickTcpCheck(secondIp, 80, 350);
      if (probe2.errorCode === "EHOSTUNREACH" || probe2.errorCode === "EPERM" || probe2.errorCode === "EACCES") {
        throw new LocalNetworkPermissionError();
      }
    }
  }

  const candidateIps = new Set<string>(arpIps);
  for (const sub of subnets) {
    for (let host = 1; host <= 254; host++) {
      const ip = `${sub.prefix24}.${host}`;
      if (ip !== sub.selfIp) candidateIps.add(ip);
    }
  }

  const allIps = Array.from(candidateIps);
  const openHosts: Array<{ ip: string; has6466: boolean; has8009: boolean }> = [];

  // Scan in batches of 48 hosts (~96 sockets max at once) so we finish /24 in ~1.2s cleanly
  const BATCH_SIZE = 48;
  for (let i = 0; i < allIps.length; i += BATCH_SIZE) {
    const slice = allIps.slice(i, i + BATCH_SIZE);
    const batchResults = await Promise.all(
      slice.map(async (ip) => {
        const [p6466, p8009] = await Promise.all([quickTcpCheck(ip, 6466, 420), quickTcpCheck(ip, 8009, 420)]);
        if (p6466.open || p8009.open) {
          return { ip, has6466: p6466.open, has8009: p8009.open };
        }
        return null;
      })
    );
    for (const hit of batchResults) {
      if (hit) openHosts.push(hit);
    }
  }

  const enriched = await Promise.all(
    openHosts.map(async (h): Promise<DiscoveredTvCandidate | null> => {
      try {
        const probed = await probeManualTvIp(h.ip, 6466, 8009);
        const meta = await fetchFriendlyDeviceMetadata(h.ip);
        return {
          ...probed,
          name: meta.name || probed.name,
          model: meta.model || probed.model,
          castUuid: meta.castUuid || probed.castUuid,
        };
      } catch {
        return null;
      }
    })
  );

  return enriched.filter((x): x is DiscoveredTvCandidate => x !== null);
}

/**
 * Multi-layer Android TV / Google TV Discovery Engine:
 *  1. macOS Bonjour (`dns-sd -t 2`) + Ephemeral Unicast-Response (`QU`) mDNS in parallel.
 *  2. If mDNS returns 0 devices (common on Wi-Fi routers with IGMP/multicast isolation!),
 *     automatically performs a fast ARP + `/24` LAN TCP sweep on ports `6466` & `8009`,
 *     AND deterministically detects macOS Sequoia Local Network Privacy blocks.
 */
export async function discoverAndroidTvs(timeoutMs = 2000): Promise<DiscoveredTvCandidate[]> {
  const sec = Math.max(1, Math.round(timeoutMs / 1000));
  const [remoteHits, castHits, udpHits] = await Promise.all([
    browseViaMacDnsSd("_androidtvremote2._tcp", sec),
    browseViaMacDnsSd("_googlecast._tcp", sec),
    browseViaUdpMdnsUnicast(Math.min(timeoutMs, 1400)),
  ]);

  const allHits = [...remoteHits, ...castHits, ...udpHits];
  const byIp = new Map<string, DiscoveredTvCandidate>();

  for (const hit of allHits) {
    if (!hit.ip) continue;
    const existing: DiscoveredTvCandidate = byIp.get(hit.ip) ?? {
      key: `ip:${hit.ip}`,
      name: hit.instanceName,
      ip: hit.ip,
      remotePort: 6466,
      pairingPort: 6467,
      castPort: 8009,
      hasRemoteV2: false,
      hasCastV2: false,
    };

    if (hit.serviceType === "_androidtvremote2._tcp") {
      existing.hasRemoteV2 = true;
      if (hit.port) {
        existing.remotePort = hit.port;
        existing.pairingPort = hit.port + 1;
      }
      if (hit.txt.bt) {
        existing.btMac = hit.txt.bt.toLowerCase();
        existing.key = `bt:${existing.btMac}`;
      }
      if (!existing.hasCastV2 && hit.instanceName) {
        existing.name = hit.instanceName;
      }
    } else if (hit.serviceType === "_googlecast._tcp") {
      existing.hasCastV2 = true;
      if (hit.port) existing.castPort = hit.port;
      if (hit.txt.fn) existing.name = hit.txt.fn;
      if (hit.txt.md) existing.model = hit.txt.md;
      if (hit.txt.id) {
        existing.castUuid = hit.txt.id.toLowerCase();
        if (!existing.btMac) existing.key = `cast:${existing.castUuid}`;
      }
    }

    byIp.set(hit.ip, existing);
  }

  if (byIp.size > 0) {
    return Array.from(byIp.values()).sort((a, b) => Number(b.hasRemoteV2) - Number(a.hasRemoteV2));
  }

  // Fallback Layer 3: Active Subnet + ARP TCP Port 6466/8009 Sweep + TCC Permission Check!
  const swept = await scanLocalSubnetFallback();
  return swept.sort((a, b) => Number(b.hasRemoteV2) - Number(a.hasRemoteV2));
}

/**
 * Unicast IP probe for segmented IoT VLANs or direct IP entry.
 */
export async function probeManualTvIp(
  ip: string,
  remotePort = 6466,
  castPort = 8009
): Promise<DiscoveredTvCandidate & { serverCertSha256?: string }> {
  const cleanIp = ip.trim();
  if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(cleanIp)) {
    throw new Error("Please enter a valid IPv4 address (for example, 192.168.1.42).");
  }

  let sawPermissionBlock = false;

  const probe6466 = new Promise<{ ok: boolean; certSha256?: string; certCn?: string }>((resolve) => {
    const timer = setTimeout(() => {
      sock.destroy();
      resolve({ ok: false });
    }, 1500);

    const sock = tls.connect({
      host: cleanIp,
      port: remotePort,
      minVersion: "TLSv1.2",
      rejectUnauthorized: false,
    });

    sock.once("secureConnect", () => {
      clearTimeout(timer);
      const peer = sock.getPeerCertificate(true);
      const sha = peer?.raw ? computeCertSha256Hex(Buffer.from(peer.raw)) : undefined;
      const cn = peer?.subject?.CN;
      sock.destroy();
      resolve({ ok: true, certSha256: sha, certCn: typeof cn === "string" ? cn : undefined });
    });

    sock.on("error", (err: NodeJS.ErrnoException) => {
      clearTimeout(timer);
      if (isLocalNetworkPermissionError(err)) {
        sawPermissionBlock = true;
      }
      const msg = err.message || "";
      if (msg.includes("ALERT") || msg.includes("certificate")) {
        resolve({ ok: true });
      } else {
        resolve({ ok: false });
      }
    });
  });

  const probeCast = (async (): Promise<{ ok: boolean }> => {
    const cast = new CastV2Client(cleanIp, castPort);
    try {
      await cast.getStatus(1400);
      return { ok: true };
    } catch (err) {
      if (isLocalNetworkPermissionError(err)) {
        sawPermissionBlock = true;
      }
      return { ok: false };
    } finally {
      cast.disconnect();
    }
  })();

  const [r6466, rCast, meta] = await Promise.all([probe6466, probeCast, fetchFriendlyDeviceMetadata(cleanIp)]);
  if (!r6466.ok && !rCast.ok) {
    if (sawPermissionBlock) {
      throw new LocalNetworkPermissionError(
        `macOS blocked Raycast from reaching ${cleanIp} (EHOSTUNREACH). Open System Settings → Privacy & Security → Local Network and toggle Raycast ON.`
      );
    }
    throw new Error(
      `No Android TV responded at ${cleanIp} (ports ${remotePort} / ${castPort}). Ensure the TV is awake and on the same Wi-Fi/LAN.`
    );
  }

  return {
    key: r6466.certSha256 ? `cert:${r6466.certSha256.slice(0, 16)}` : `ip:${cleanIp}`,
    name: meta.name || `Android TV (${cleanIp})`,
    model: meta.model,
    castUuid: meta.castUuid,
    ip: cleanIp,
    remotePort,
    pairingPort: remotePort + 1,
    castPort,
    hasRemoteV2: r6466.ok,
    hasCastV2: rCast.ok,
    serverCertSha256: r6466.certSha256,
  };
}

/**
 * Detects macOS 15 Sequoia Local Network Privacy (TCC) socket errors so the UI can offer a 1-click fix.
 */
export function isLocalNetworkPermissionError(err: unknown): boolean {
  if (err instanceof LocalNetworkPermissionError) return true;
  const msg = err instanceof Error ? err.message : String(err);
  const code = (err as NodeJS.ErrnoException | undefined)?.code;
  return (
    code === "EHOSTUNREACH" ||
    code === "EPERM" ||
    code === "EACCES" ||
    msg.includes("EHOSTUNREACH") ||
    msg.includes("EPERM") ||
    msg.includes("No route to host")
  );
}

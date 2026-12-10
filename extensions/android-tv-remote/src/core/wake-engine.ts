import { execFile } from "node:child_process";
import dgram from "node:dgram";
import os from "node:os";
import { promisify } from "node:util";
import { CAST_APP_IDS, CastV2Client } from "../protocols/cast-v2/cast-client";
import { ClientCertificate } from "../protocols/remote-v2/cert-gen";
import { RemoteKeyCode } from "../protocols/remote-v2/keycodes";
import { AtvRemoteClient } from "../protocols/remote-v2/remote-client";
import { discoverAndroidTvs } from "./discovery";

const execFileAsync = promisify(execFile);

/**
 * Normalizes MAC octets, fixing macOS `/usr/sbin/arp` stripping leading zeros (e.g. `be:71:da:8:ad:21`).
 */
export function normalizeMacAddress(raw: string): string | undefined {
  const cleaned = raw.trim().toLowerCase().replace(/-/g, ":");
  const parts = cleaned.split(":");
  if (parts.length !== 6) return undefined;
  const padded: string[] = [];
  for (const part of parts) {
    if (!/^[0-9a-f]{1,2}$/.test(part)) return undefined;
    padded.push(part.padStart(2, "0"));
  }
  const mac = padded.join(":");
  if (mac === "00:00:00:00:00:00" || mac === "ff:ff:ff:ff:ff:ff") return undefined;
  return mac;
}

/**
 * Resolves the TV's real Wi-Fi/Ethernet NIC MAC address from macOS's ARP table after a live TCP session.
 * Note: Never use `_androidtvremote2._tcp` TXT `bt=` for WoL because `bt=` is the Bluetooth MAC!
 */
export async function lookupArpLanMac(ip: string): Promise<string | undefined> {
  try {
    const { stdout } = await execFileAsync("/usr/sbin/arp", ["-n", ip], { timeout: 1000 });
    const match = stdout.match(/\bat\s+([0-9a-fA-F]{1,2}(?::[0-9a-fA-F]{1,2}){5})\b/);
    if (match?.[1]) {
      return normalizeMacAddress(match[1]);
    }
  } catch {
    // ARP entry unavailable across routed VLANs; caller keeps existing or manual MAC
  }
  return undefined;
}

export function computeSubnetBroadcast(targetIp: string): string | undefined {
  const ifaces = os.networkInterfaces();
  const ipToInt = (ip: string) =>
    ip.split(".").reduce((acc, oct) => ((acc << 8) | (parseInt(oct, 10) & 0xff)) >>> 0, 0);
  const intToIp = (n: number) => `${(n >>> 24) & 0xff}.${(n >>> 16) & 0xff}.${(n >>> 8) & 0xff}.${n & 0xff}`;

  const targetInt = ipToInt(targetIp);
  for (const list of Object.values(ifaces)) {
    for (const info of list ?? []) {
      if (info.family === "IPv4" && !info.internal && info.netmask) {
        const maskInt = ipToInt(info.netmask);
        const addrInt = ipToInt(info.address);
        if ((targetInt & maskInt) === (addrInt & maskInt)) {
          const bcast = (addrInt | (~maskInt >>> 0)) >>> 0;
          return intToIp(bcast);
        }
      }
    }
  }
  return undefined;
}

export function buildMagicPacket(normalizedMac: string): Buffer {
  const macBytes = Buffer.from(normalizedMac.replace(/:/g, ""), "hex");
  if (macBytes.length !== 6) {
    throw new Error(`Invalid MAC address for Wake-on-LAN: ${normalizedMac}`);
  }
  const header = Buffer.alloc(6, 0xff);
  const body = Buffer.alloc(16 * 6);
  for (let i = 0; i < 16; i++) {
    macBytes.copy(body, i * 6);
  }
  return Buffer.concat([header, body]);
}

export async function sendWakeOnLanBurst(macAddress: string, targetIp?: string): Promise<void> {
  const mac = normalizeMacAddress(macAddress);
  if (!mac) return;

  const packet = buildMagicPacket(mac);
  const destinations = new Set<string>(["255.255.255.255"]);
  if (targetIp) {
    destinations.add(targetIp);
    const subBcast = computeSubnetBroadcast(targetIp);
    if (subBcast) destinations.add(subBcast);
  }

  await new Promise<void>((resolve) => {
    const sock = dgram.createSocket("udp4");
    sock.once("error", () => {
      try {
        sock.close();
      } catch {
        // Ignore
      }
      resolve();
    });

    sock.bind(0, () => {
      try {
        sock.setBroadcast(true);
      } catch {
        // Ignore
      }
      const sends: Promise<void>[] = [];
      for (const dest of destinations) {
        for (const port of [9, 7]) {
          sends.push(
            new Promise((r) => {
              sock.send(packet, port, dest, () => r());
            })
          );
        }
      }
      Promise.all(sends).finally(() => {
        try {
          sock.close();
        } catch {
          // Ignore
        }
        resolve();
      });
    });
  });
}

export interface WakeTargetInfo {
  ip: string;
  remotePort: number;
  castPort: number;
  lanMac?: string;
  btMac?: string;
  castUuid?: string;
  remoteServerCertSha256?: string;
}

async function tryDiscreteRemoteWake(
  host: string,
  port: number,
  clientCert: ClientCertificate,
  expectedServerCertSha256?: string,
  timeoutMs = 950
): Promise<{ connected: boolean; confirmedAwake: boolean }> {
  const remote = new AtvRemoteClient({
    host,
    port,
    clientCert,
    expectedServerCertSha256,
    connectTimeoutMs: timeoutMs,
  });
  try {
    await remote.connect();
    await remote.sendKey(RemoteKeyCode.KEYCODE_WAKEUP);
    const powerState = await remote.waitForPowerState(350);
    return {
      connected: true,
      confirmedAwake: powerState !== false,
    };
  } catch {
    return { connected: false, confirmedAwake: false };
  } finally {
    remote.disconnect();
  }
}

/**
 * Non-destructive Multi-stage TV Wake Engine:
 *  1. ALWAYS tries discrete Remote v2 (`:6466`) `KEYCODE_WAKEUP (224)` FIRST — if the TV is reachable
 *     and wakes (or is already awake), returns immediately WITHOUT touching Cast or interrupting playback!
 *  2. Only when Remote v2 cannot reach the TV (or reports it still in standby) does it inspect CastV2 (`:8009`)
 *     and launch Backdrop (`E8C28D3C`) + Wake-on-LAN to trigger HDMI-CEC `<Image View On>`.
 */
export async function orchestrateTvWake(
  target: WakeTargetInfo,
  clientCert: ClientCertificate,
  maxWaitMs = 9500
): Promise<{ ok: boolean; updatedIp: string; methodUsed: string }> {
  let currentIp = target.ip;

  // Stage 1: Try non-destructive discrete Remote v2 KEYCODE_WAKEUP (224) FIRST
  const initialRemote = await tryDiscreteRemoteWake(
    currentIp,
    target.remotePort,
    clientCert,
    target.remoteServerCertSha256,
    1000
  );
  if (initialRemote.connected && initialRemote.confirmedAwake) {
    return {
      ok: true,
      updatedIp: currentIp,
      methodUsed: "Remote Wakeup",
    };
  }

  // Stage 2: Remote v2 was unreachable or TV remained in standby; check Cast status before launching Backdrop
  let shouldLaunchBackdrop = true;
  {
    const castProbe = new CastV2Client(currentIp, target.castPort);
    try {
      const st = await castProbe.getStatus(900);
      if (!st.isStandBy && st.isActiveInput) {
        // TV is already active on Cast; do NOT launch Backdrop over active playback
        return {
          ok: true,
          updatedIp: currentIp,
          methodUsed: "Already Awake",
        };
      }
      shouldLaunchBackdrop = Boolean(st.isStandBy || !st.isActiveInput);
    } catch {
      // Cast unreachable (deep sleep); Backdrop + WoL needed
      shouldLaunchBackdrop = true;
    } finally {
      castProbe.disconnect();
    }
  }

  const startedAt = Date.now();

  // Stage 3: Fire WoL burst if LAN MAC is known
  if (target.lanMac) {
    await sendWakeOnLanBurst(target.lanMac, currentIp);
  }

  // Stage 4: Launch CastV2 Backdrop ONLY because TV was unreachable or confirmed in standby / inactive HDMI
  let castWoke = false;
  const castWakePromise = shouldLaunchBackdrop
    ? (async () => {
        const cast = new CastV2Client(currentIp, target.castPort);
        try {
          await cast.launchApp(CAST_APP_IDS.BACKDROP_AMBIENT, 3000);
          castWoke = true;
        } catch {
          // Device may still be booting Wi-Fi
        } finally {
          cast.disconnect();
        }
      })()
    : Promise.resolve();

  // Stage 5: Poll Remote v2 port 6466 every 450ms and send discrete KEYCODE_WAKEUP (224)
  let refreshedMdns = false;
  while (Date.now() - startedAt < maxWaitMs) {
    if (target.lanMac && Date.now() - startedAt > 1800 && Date.now() - startedAt < 2400) {
      await sendWakeOnLanBurst(target.lanMac, currentIp);
    }

    if (!refreshedMdns && Date.now() - startedAt > 3000) {
      refreshedMdns = true;
      try {
        const found = await discoverAndroidTvs(900);
        const match = found.find(
          (c) => (target.btMac && c.btMac === target.btMac) || (target.castUuid && c.castUuid === target.castUuid)
        );
        if (match?.ip) currentIp = match.ip;
      } catch {
        // Ignore mDNS error during wake poll
      }
    }

    const res = await tryDiscreteRemoteWake(
      currentIp,
      target.remotePort,
      clientCert,
      target.remoteServerCertSha256,
      900
    );
    if (res.connected && res.confirmedAwake) {
      return {
        ok: true,
        updatedIp: currentIp,
        methodUsed: castWoke
          ? "Cast HDMI-CEC + Remote Wakeup"
          : target.lanMac
            ? "WoL + Remote Wakeup"
            : "Remote Wakeup",
      };
    }

    await new Promise((r) => setTimeout(r, 450));
  }

  await castWakePromise;
  if (castWoke) {
    return { ok: true, updatedIp: currentIp, methodUsed: "Google Cast HDMI-CEC Wake" };
  }

  return { ok: false, updatedIp: currentIp, methodUsed: "Timed Out" };
}

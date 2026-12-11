import { spawn } from "child_process";
import { existsSync } from "fs";
import { isIP } from "net";
import { lookup } from "dns/promises";
import { hostBase } from "./server-match";

export type TailscalePeer = { name: string; ip: string };

export type TailscaleResult = {
  peers: TailscalePeer[];
  available: boolean;
};

function usableResolvedIp(address: string): boolean {
  if (isIP(address) !== 4) return false;
  const first = Number(address.split(".")[0]);
  return first !== 0 && first !== 127 && first < 224 && !address.startsWith("169.254.");
}

export async function resolveLanIp(host: string): Promise<string | undefined> {
  if (isIP(host) === 4) return usableResolvedIp(host) ? host : undefined;
  try {
    const addresses = await Promise.race([
      lookup(host, { family: 4, all: true }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("DNS timed out")), 4000)),
    ]);
    return addresses.find((entry) => usableResolvedIp(entry.address))?.address;
  } catch {
    return undefined;
  }
}

function tailscaleCommands(): string[] {
  return [
    "/usr/local/bin/tailscale",
    "/opt/homebrew/bin/tailscale",
    "/Applications/Tailscale.app/Contents/MacOS/Tailscale",
  ].filter(existsSync);
}

function readStatus(cmd: string): Promise<string | undefined> {
  return new Promise((resolve) => {
    const child = spawn(cmd, ["status", "--json"], { stdio: ["ignore", "pipe", "ignore"] });
    let output = "";
    let settled = false;
    const finish = (value?: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      finish();
    }, 5000);
    child.stdout.on("data", (chunk) => {
      output += String(chunk);
      if (output.length > 2_000_000) {
        child.kill("SIGTERM");
        finish();
      }
    });
    child.on("error", () => finish());
    child.on("close", (code) => finish(code === 0 ? output : undefined));
  });
}

export async function listTailscalePeers(): Promise<TailscaleResult> {
  let output: string | undefined;
  for (const cmd of tailscaleCommands()) {
    output = await readStatus(cmd);
    if (output) break;
  }
  if (!output) return { peers: [], available: false };
  try {
    const status = JSON.parse(output) as {
      BackendState?: string;
      Self?: { HostName?: string; DNSName?: string; TailscaleIPs?: string[] };
      Peer?: Record<string, { HostName?: string; DNSName?: string; TailscaleIPs?: string[] }>;
    };
    if (status.BackendState && status.BackendState !== "Running") return { peers: [], available: false };
    const peers: TailscalePeer[] = [];
    // `Self` matters when the SMB server is the Mac running this extension.
    for (const peer of [...Object.values(status.Peer || {}), ...(status.Self ? [status.Self] : [])]) {
      const ip = peer.TailscaleIPs?.find((address) => isIP(address) === 4);
      const name = peer.HostName || peer.DNSName?.replace(/\.$/, "") || "";
      if (ip && name && !peers.some((entry) => entry.ip === ip)) peers.push({ name, ip });
    }
    return { peers: peers.sort((a, b) => a.name.localeCompare(b.name)), available: true };
  } catch {
    return { peers: [], available: false };
  }
}

/** Exact first DNS label only. A display label is deliberately not used for identity matching. */
export function matchingTailscalePeers(host: string, peers: TailscalePeer[]): TailscalePeer[] {
  if (isIP(host)) return [];
  const name = hostBase(host);
  return peers.filter((peer) => hostBase(peer.name) === name);
}

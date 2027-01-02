import { environment } from "@raycast/api";
import { execFile } from "node:child_process";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import type { Provider, Server } from "../vpn";

const run = promisify(execFile);
const API = "https://api.nordvpn.com/v1";
export const TOKEN_PAGE =
  "https://my.nordaccount.com/dashboard/nordvpn/manual-configuration/";
const CACHE = () => join(environment.supportPath, "nord-servers.json");
/** Standard servers (no Double VPN, Onion or Dedicated IP) with WireGuard, only the fields used. */
const SERVERS_URL = `${API}/servers?limit=20000&${[
  "filters[servers_technologies][identifier]=wireguard_udp",
  "filters[servers_groups][identifier]=legacy_standard",
  ...[
    "hostname",
    "station",
    "load",
    "locations.country.code",
    "locations.country.city.name",
    "technologies.identifier",
    "technologies.metadata",
  ].map((f) => `fields[servers.${f}]`),
]
  .map(encodeURI)
  .join("&")}`;

type ApiServer = {
  hostname: string;
  station: string;
  load: number;
  locations: { country: { code: string; city?: { name: string } } }[];
  technologies: {
    identifier: string;
    metadata: { name: string; value: string }[];
  }[];
};

/** Every server, least loaded first. Downloaded at most every 10 minutes; the last copy when offline. */
async function servers(): Promise<Server[]> {
  const cached = () => JSON.parse(readFileSync(CACHE(), "utf8")) as Server[];
  if (existsSync(CACHE()) && Date.now() - statSync(CACHE()).mtimeMs < 600000)
    return cached();
  try {
    const response = await fetch(SERVERS_URL);
    if (!response.ok) throw new Error(`NordVPN answered ${response.status}`);
    const list = ((await response.json()) as ApiServer[])
      .map((s) => ({
        name: s.hostname.split(".")[0],
        country: s.locations[0]?.country.code,
        city: s.locations[0]?.country.city?.name ?? null,
        load: s.load,
        ip: s.station,
        key: s.technologies
          .find((t) => t.identifier === "wireguard_udp")
          ?.metadata.find((m) => m.name === "public_key")?.value as string,
      }))
      .filter((s) => s.country && s.key)
      .sort((a, b) => a.load - b.load);
    await mkdir(environment.supportPath, { recursive: true });
    writeFileSync(CACHE(), JSON.stringify(list));
    return list;
  } catch (error) {
    if (existsSync(CACHE())) return cached();
    throw error;
  }
}

/**
 * Servers your key connected to in the last 12 hours, by IP, with when. NordVPN ties a key to the servers
 * it connects to for hours, and refuses new ones once it holds about 10, across every device using the key.
 */
const HELD = () => join(environment.supportPath, "nord-held.json");
const HOLD = 12 * 3600000;

function held(): Record<string, number> {
  try {
    const all = JSON.parse(readFileSync(HELD(), "utf8")) as Record<
      string,
      number
    >;
    return Object.fromEntries(
      Object.entries(all).filter(([, at]) => Date.now() - at < HOLD),
    );
  } catch {
    return {};
  }
}

/** The country set in macOS's Language & Region settings, where the nearest servers usually are. */
async function homeCountry() {
  const { stdout } = await run("/usr/bin/defaults", [
    "read",
    "-g",
    "AppleLocale",
  ]).catch(() => ({ stdout: "" }));
  return (
    stdout.match(/@rg=([a-z]{2})/i)?.[1] ?? stdout.match(/_([A-Z]{2})/)?.[1]
  )?.toUpperCase();
}

/** Your NordLynx (WireGuard) key, as the [Interface] of a WireGuard config, for an access token. */
export async function nordConfig(token: string) {
  const response = await fetch(`${API}/users/services/credentials`, {
    headers: {
      Authorization: `Basic ${Buffer.from(`token:${token.trim()}`).toString("base64")}`,
    },
  });
  if (response.status === 401 || response.status === 403)
    throw new Error("NordVPN didn't accept this token");
  if (!response.ok) throw new Error(`NordVPN answered ${response.status}`);
  const { nordlynx_private_key: key } = (await response.json()) as {
    nordlynx_private_key?: string;
  };
  if (!key) throw new Error("NordVPN has no WireGuard key for this account");
  // NordVPN gives every NordLynx client the same address, and its own DNS.
  return `[Interface]\nPrivateKey = ${key}\nAddress = 10.5.0.2/32\nDNS = 103.86.96.100,103.86.99.100\n`;
}

export const nord: Provider = {
  id: "nord",
  name: "NordVPN",
  // Nord's round glyph, shrunk to the bottom left, with the flag in a badge at its top right.
  badge: "50,45,19,22",

  /** The least loaded server in each country: yours first, then the countries with the most servers. */
  async bestServers() {
    const [all, home] = await Promise.all([servers(), homeCountry()]);
    const best = new Map<string, Server>();
    const count = new Map<string, number>();
    for (const s of all) {
      if (!best.has(s.country)) best.set(s.country, s);
      count.set(s.country, (count.get(s.country) ?? 0) + 1);
    }
    const rank = (s: Server) =>
      s.country === home ? Infinity : count.get(s.country)!;
    return [...best.values()].sort((a, b) => rank(b) - rank(a));
  },

  /**
   * The servers in the country your key already holds, under 80% load, skipping `exclude`, so a connect takes no new one
   * of NordVPN's 10. With none, the country's 24 least loaded, each city's least loaded first, so a
   * country with many cities has its nearest one pinged.
   */
  async candidates(country, exclude) {
    const turn = new Map<string | null, number>();
    const inCountry = (await servers()).filter(
      (s) => s.country === country && s.ip !== exclude,
    );
    const mine = held();
    // (One past 80% load is let go: a new server beats a slow one.)
    const kept = inCountry.filter((s) => mine[s.ip] && s.load < 80);
    if (kept.length) return kept;
    return inCountry
      .map((s) => {
        const n = turn.get(s.city) ?? 0;
        turn.set(s.city, n + 1);
        return { s, n };
      })
      .sort((a, b) => a.n - b.n)
      .map(({ s }) => s)
      .slice(0, 24);
  },

  serverByIp: async (ip) => (await servers()).find((s) => s.ip === ip),

  connected(server) {
    writeFileSync(
      HELD(),
      JSON.stringify({ ...held(), [server.ip]: Date.now() }),
    );
  },
};

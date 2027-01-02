import { executeSQL } from "@raycast/utils";
import { execFile } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { Provider, Server } from "../vpn";

const run = promisify(execFile);
const container = join(
  homedir(),
  "Library/Containers/ch.protonvpn.mac/Data/Library",
);
// The Proton VPN app's own server list, with the loads and scores from its last download.
const DB = join(container, "Application Support/database.sqlite");
export const KEY_PAGE = "https://account.proton.me/vpn/WireGuard";
export const APP = "/Applications/ProtonVPN.app";

/** Whether the Proton VPN app is installed and signed in, with a server list. */
export const hasApp = () => existsSync(DB);

const sqlite = <T>(sql: string) => executeSQL<T>(DB, sql);

async function userTier() {
  const { stdout } = await run("/usr/bin/defaults", [
    "read",
    join(container, "Preferences/ch.protonvpn.mac"),
    "userTier",
  ]).catch(() => ({ stdout: "0" }));
  return Number(stdout.trim()) || 0;
}

/**
 * Servers ranked within their country, fastest first. Proton's own pick: the lowest score among
 * servers that are online, in your plan, and not Secure Core (1), Tor (2) or restricted (32).
 */
const ranked = async () => `
  select l.name, l.exitCountryCode as country, l.city, s.score, s.load, e.entryIP as ip, e.x25519PublicKey as key,
    row_number() over (partition by l.exitCountryCode order by s.score) as rank
  from logical l join logicalStatus s on s.logicalId = l.id join endpoint e on e.logicalId = l.id
  where s.status = 1 and e.status = 1 and l.tier <= ${await userTier()} and l.feature & 35 = 0
    and l.gatewayName is null and e.x25519PublicKey is not null`;

/** A Proton WireGuard config waiting in Downloads. */
export function downloadedConfig() {
  const dir = join(homedir(), "Downloads");
  try {
    return readdirSync(dir)
      .filter((f) => f.endsWith(".conf"))
      .map((f) => join(dir, f))
      .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)
      .find((f) =>
        /^\[Interface\][\s\S]*^PrivateKey\s*=/m.test(readFileSync(f, "utf8")),
      );
  } catch {
    return undefined;
  }
}

export const proton: Provider = {
  id: "proton",
  name: "Proton VPN",
  // Proton's glyph already has a badge at its top right: the flag goes in it.
  badge: "64,43,21,24",

  /** The fastest server in each country, fastest country first. */
  bestServers: async () =>
    sqlite<Server>(
      `select name, country, city, load, ip, key from (${await ranked()}) where rank = 1 order by score`,
    ),

  /**
   * The country's 8 best by Proton's score (which weighs load), skipping `exclude`. Many logical
   * servers share one machine: each counts once, under its best name.
   */
  async candidates(country, exclude) {
    if (!/^[A-Z]{2}$/.test(country)) return [];
    const rows = await sqlite<Server>(
      `select name, country, city, load, ip, key from (${await ranked()}) where country = '${country}' order by rank`,
    );
    const seen = new Set<string>(exclude ? [exclude] : []);
    return rows.filter((s) => !seen.has(s.ip) && seen.add(s.ip)).slice(0, 8);
  },

  async serverByIp(ip) {
    if (!/^[0-9.]+$/.test(ip)) return undefined;
    const [server] = await sqlite<Server>(
      `select l.name, l.exitCountryCode as country, l.city, s.load from endpoint e join logical l on l.id = e.logicalId left join logicalStatus s on s.logicalId = l.id where e.entryIP = '${ip}' limit 1`,
    );
    return server;
  },
};

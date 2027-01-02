import {
  Color,
  LaunchType,
  LocalStorage,
  Toast,
  environment,
  getPreferenceValues,
  launchCommand,
  showHUD,
  showToast,
} from "@raycast/api";
import { runAppleScript, showFailureToast } from "@raycast/utils";
import { execFile } from "node:child_process";
import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir, userInfo } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { nord } from "./providers/nord";
import { downloadedConfig, hasApp, proton } from "./providers/proton";

const run = promisify(execFile);
const HELPER = "/usr/local/libexec/vpn-switcher/vpn-switcher-wg";
/** Bump with assets/helper/vpn-switcher-wg; an older installed helper asks to be updated. */
const HELPER_VERSION = "2";
/** The helper from when the extension was "protonvpn". Updating moves its keys over. */
const OLD_HELPER = "/usr/local/libexec/protonvpn/protonvpn-wg";
const PREFIXES = ["/opt/homebrew", "/usr/local"];

export type Server = {
  name: string;
  country: string;
  city: string | null;
  load: number;
  ip: string;
  key: string;
  /** Measured ping in ms, once measured (Infinity when it didn't answer). */
  ms?: number;
};

/** Where the server list and keys come from. Every provider's servers speak plain WireGuard. */
export type Provider = {
  id: "proton" | "nord";
  name: string;
  /** Where the flag goes on the menu bar glyph, in a 64 px icon: glyph size, badge centre, radius, gap. */
  badge: string;
  /** The best server in each country, the one to offer first at the top. */
  bestServers(): Promise<Server[]>;
  /** The country's servers worth pinging, best first, without `exclude` (a server IP). */
  candidates(country: string, exclude?: string): Promise<Server[]>;
  serverByIp(ip: string): Promise<Server | undefined>;
  /** Called after each successful connect, with the server. */
  connected?(server: Server): void;
};

/** The provider picked in the extension's preferences. */
export const provider = () =>
  getPreferenceValues<Preferences>().provider === "nord" ? nord : proton;

// ---- Countries

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
const iso = (code: string) => (code === "UK" ? "GB" : code);
export const countryName = (code: string) => regionNames.of(iso(code)) ?? code;
export const loadColor = (load: number) =>
  load < 50 ? Color.Green : load < 80 ? Color.Yellow : Color.Red;
export const flag = (code: string) =>
  String.fromCodePoint(...[...iso(code)].map((c) => 0x1f1a5 + c.charCodeAt(0)));

// ---- Servers

export const bestServers = () => provider().bestServers();

/**
 * Shortest round trip to `ip` in ms, measured outside the tunnel; Infinity when it doesn't answer. By ping, or
 * where a server drops ping (about 2 in 3, 2026-12-19), by the time a TCP connect to its port 443 takes
 * (some 15 ms more, nc's start included).
 */
async function ping(ip: string, ifname?: string) {
  const bound = (args: string[]) => (ifname ? ["-b", ifname, ...args] : args);
  const { stdout } = await run(
    "/sbin/ping",
    bound(["-c", "3", "-i", "0.2", "-t", "1", "-q", ip]),
  ).catch((error) => ({ stdout: String(error.stdout ?? "") }));
  // The fastest of the 3 replies: a late one says nothing about the route (Proton's: 18, 78, 90 ms).
  const min = stdout.match(/= ([\d.]+)\//)?.[1];
  if (min) return Number(min);
  const start = performance.now();
  return run("/usr/bin/nc", bound(["-z", "-G", "1", ip, "443"])).then(
    () => performance.now() - start,
    () => Infinity,
  );
}

/** The interface of the real default route, so pings skip the tunnel's routes. */
const physicalInterface = () =>
  run("/usr/sbin/netstat", ["-rn", "-f", "inet"])
    .then(
      ({ stdout }) =>
        stdout
          .split("\n")
          .map((line) => line.trim().split(/\s+/))
          .find((c) => c[0] === "default" && !c[3]?.startsWith("utun"))?.[3],
    )
    .catch(() => undefined);

/** Under 80% load (yellow or green in the lists): busier servers slow you down whatever their ping. */
const roomy = (s: Server) => s.load < 80 && Number.isFinite(s.ms);

/**
 * The server with the lowest ping from here among the provider's candidates in `country`, skipping
 * `exclude`, those under 80% load first. Undefined when the country has no other server.
 */
async function fastestIn(country: string, exclude?: string) {
  const candidates = await provider().candidates(country, exclude);
  const ifname = await physicalInterface();
  const timed = await Promise.all(
    candidates.map(async (s) => ({ ...s, ms: await ping(s.ip, ifname) })),
  );
  // Stable sort: servers that don't answer keep the provider's order.
  return timed.sort(
    (a, b) =>
      Number(roomy(b)) - Number(roomy(a)) ||
      (a.ms === b.ms ? 0 : a.ms < b.ms ? -1 : 1),
  )[0];
}

const PINGED = 600000;
/** Pings at once: more crowd each other out (2026-12-19: 150 at once read Germany 127 ms, 20 at once 17 ms). */
const AT_ONCE = 20;

/**
 * The ping to each server, by IP, measured outside the tunnel at most every 10 minutes (Infinity when
 * it doesn't answer), 20 at a time in the given order; `progress` gets them after each 20. For showing:
 * connect() still pings the whole country.
 */
export async function pings(
  servers: Server[],
  progress?: (ms: Record<string, number>) => void,
) {
  const saved = JSON.parse(
    (await LocalStorage.getItem<string>("pings")) ?? "{}",
  ) as Record<string, [ms: number | null, at: number]>;
  const all = Object.fromEntries(
    Object.entries(saved).filter(([, [, at]]) => Date.now() - at < PINGED),
  );
  // (JSON keeps Infinity as null.)
  const read = () =>
    Object.fromEntries(
      Object.entries(all).map(([ip, [ms]]) => [ip, ms ?? Infinity]),
    );
  const ifname = await physicalInterface();
  const todo = servers.filter((s) => !all[s.ip]);
  for (let i = 0; i < todo.length; i += AT_ONCE) {
    await Promise.all(
      todo.slice(i, i + AT_ONCE).map(async (s) => {
        all[s.ip] = [await ping(s.ip, ifname), Date.now()];
      }),
    );
    await LocalStorage.setItem("pings", JSON.stringify(all));
    progress?.(read());
  }
  return read();
}

/** "42 ms", once pinged and answered. */
export const msText = (ms?: number) =>
  ms !== undefined && Number.isFinite(ms) ? `${Math.round(ms)} ms` : undefined;

/** Switches to the fastest other server in the connected country, for when this one is slow or full. */
export async function switchServer(ip: string, country: string) {
  const server = await fastestIn(country, ip);
  if (server) return connect(server);
  await showHUD(`No other server in ${countryName(country)}`);
  return false;
}

export const serverByIp = (ip: string) => provider().serverByIp(ip);

// ---- Tunnel

const helper = (...args: string[]) =>
  run("/usr/bin/sudo", ["-n", HELPER, ...args]).then((r) => r.stdout.trim());

/** IP of the connected server, or "" when off. */
export const connectedIp = () =>
  helper("status", provider().id).catch(() => "");

/**
 * The provider's menu bar glyph with the country's flag in a badge, for light and dark menu bars;
 * dimmed while connecting. Drawn once per country by macOS (JavaScript for Automation), then cached.
 */
/** The countries in assets/flags.png, in order (flags from flag-icons, MIT). */
const FLAGS =
  "ad ae af al am ao ar at au az ba bd be bg bh bn bo br bt by ca cd ch ci cl cm cn co cr cu cy cz de dk do dz ec ee eg er es et fi fr ga gb ge gh gl gn gr gt hk hn hr ht hu id ie il in iq is it jm jo jp ke kg kh km kr kw kz la lb li lk lt lu lv ly ma mc md me mk mm mn mo mr mt mu mx my mz ng ni nl no np nz om pa pe pg ph pk pl pr ps pt py qa ro rs ru rw sa sd se sg si sk sn so ss sv sy td tg th tj tm tn tr tw tz ua ug us uy uz ve vn xk ye za zw";

export async function flagIcon(country: string, dim = false) {
  const dir = join(environment.supportPath, "icons");
  const { id, badge } = provider();
  const base = join(dir, `${id}-${country}${dim ? "-dim" : ""}-v6`);
  const index = FLAGS.split(" ").indexOf(iso(country).toLowerCase());
  const icon = { light: `${base}-light.png`, dark: `${base}-dark.png` };
  if (!existsSync(icon.light) || !existsSync(icon.dark)) {
    await mkdir(dir, { recursive: true });
    await runAppleScript(
      readFileSync(join(environment.assetsPath, "flag-icon.js"), "utf8"),
      [
        join(environment.assetsPath, `${id}-on.png`),
        index >= 0 ? join(environment.assetsPath, "flags.png") : flag(country),
        base,
        dim ? "1" : "0",
        String(index),
        badge,
      ],
      { language: "JavaScript" },
    );
  }
  return icon;
}

/** The country being connected to, while it is (for 20 s at most, should a connect die). */
export async function connecting() {
  const saved = await LocalStorage.getItem<string>("connecting");
  const pending = saved
    ? (JSON.parse(saved) as { country: string; at: number })
    : undefined;
  return pending && Date.now() - pending.at < 20000
    ? pending.country
    : undefined;
}

// Redraws the menu bar. Inside the menu bar itself a relaunch would replace the running command
// mid-connect, so there it only reloads its data.
let redraw: (() => void) | undefined;
export const onMenuBarChange = (callback: () => void) => (redraw = callback);
const refreshMenuBar = async () => {
  if (redraw) return redraw();
  await launchCommand({ name: "menu-bar", type: LaunchType.Background }).catch(
    () => undefined,
  );
};

function reason(error: unknown) {
  const text = String((error as { stderr?: string }).stderr || error);
  if (text.includes("no handshake")) {
    const stayed = text.includes("still connected")
      ? "You're still on your previous server. "
      : "";
    return provider().id === "nord"
      ? `NordVPN didn't answer. ${stayed}It allows 10 connections at once, and servers you just left still count: wait a few minutes. A new account first needs one NordLynx connection in the NordVPN app.`
      : `The server didn't answer. ${stayed}Try another country.`;
  }
  if (text.includes("password is required") || text.includes("no key"))
    return "Finish setup in Connect VPN first.";
  return text.trim().split("\n").pop() ?? text;
}

/** The city, or the server's name when the provider gives none. */
const place = (s: Server) => s.city || s.name;

/**
 * Connects to the fastest server in `pick`'s country, measured by ping, or to `pick` itself once
 * measured. Reports progress and failure itself; resolves to whether it connected.
 */
export async function connect(pick: Server) {
  const where = `${flag(pick.country)} ${countryName(pick.country)}`;
  // The menu bar can't show toasts; its icon shows the progress instead.
  const toast =
    environment.commandMode === "menu-bar"
      ? undefined
      : await showToast({
          style: Toast.Style.Animated,
          title: `Connecting to ${where}…`,
          message:
            pick.ms === undefined ? "Finding the fastest server" : place(pick),
        });
  // The menu bar shows the country dimmed right away, while the tunnel comes up.
  await LocalStorage.setItem(
    "connecting",
    JSON.stringify({ country: pick.country, at: Date.now() }),
  );
  refreshMenuBar();
  const server =
    pick.ms === undefined
      ? ((await fastestIn(pick.country).catch(() => undefined)) ?? pick)
      : pick;
  if (toast) toast.message = place(server);
  try {
    await helper("up", server.ip, server.key, provider().id);
    provider().connected?.(server);
    await LocalStorage.removeItem("connecting");
    await LocalStorage.setItem("connectedAt", Date.now());
    const recent = await recentCountries();
    await LocalStorage.setItem(
      "recentCountries",
      JSON.stringify(
        [server.country, ...recent.filter((c) => c !== server.country)].slice(
          0,
          10,
        ),
      ),
    );
    await refreshMenuBar();
    await showHUD(
      [
        `Connected to ${where}`,
        place(server),
        Number.isFinite(server.ms) && `${Math.round(server.ms!)} ms`,
        // Load only when it's high enough to slow you down (red in the lists).
        server.load >= 80 && `${server.load}% load`,
      ]
        .filter(Boolean)
        .join(" · "),
    );
    return true;
  } catch (error) {
    await LocalStorage.removeItem("connecting");
    await refreshMenuBar();
    const title = `Couldn't connect to ${countryName(server.country)}`;
    if (!toast) await showHUD(`${title}: ${reason(error)}`);
    else {
      toast.style = Toast.Style.Failure;
      toast.title = title;
      toast.message = reason(error);
    }
    return false;
  }
}

export async function disconnect() {
  await helper("down");
  await LocalStorage.removeItem("connectedAt");
  await refreshMenuBar();
  await showHUD("VPN disconnected");
}

/** Countries you connected to, most recent first. */
export async function recentCountries(): Promise<string[]> {
  const saved = await LocalStorage.getItem<string>("recentCountries");
  if (saved) return JSON.parse(saved);
  const last = await LocalStorage.getItem<string>("lastCountry");
  return last ? [last] : [];
}

export const lastCountry = async () => (await recentCountries())[0];

/** Opens Connect VPN, for the full list or to finish setup. */
export async function openConnect() {
  try {
    await launchCommand({ name: "connect", type: LaunchType.UserInitiated });
  } catch (error) {
    await showFailureToast(error, { title: "Couldn't open Connect VPN" });
  }
}

// ---- Setup

export type Setup = {
  provider: Provider["id"];
  ready: boolean;
  /** Proton only: the Proton VPN app, which supplies the server list. */
  app: boolean;
  tools: boolean;
  brew?: string;
  /** The helper, with a key for this provider. */
  installed: boolean;
  /** Installed, but older than this extension's helper. */
  outdated: boolean;
  /** Proton only: a WireGuard config waiting in Downloads. */
  config?: string;
};

const findBin = (name: string) =>
  PREFIXES.map((p) => `${p}/bin/${name}`).find(existsSync);

export async function checkSetup(): Promise<Setup> {
  const { id } = provider();
  const [installed, version] = await Promise.all([
    helper("status", id).then(
      () => true,
      () => false,
    ),
    helper("version").catch(() => ""),
  ]);
  const old = !installed && existsSync(OLD_HELPER);
  const outdated = old || (installed && version !== HELPER_VERSION);
  const app = id !== "proton" || hasApp();
  return {
    provider: id,
    ready: installed && !outdated && app,
    outdated,
    app,
    tools: installed || (!!findBin("wg") && !!findBin("wireguard-go")),
    brew: findBin("brew"),
    installed: installed || old,
    config: installed || id !== "proton" ? undefined : downloadedConfig(),
  };
}

export async function installTools(brew: string): Promise<boolean> {
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: "Installing WireGuard tools…",
  });
  try {
    await run(brew, ["install", "wireguard-tools"], {
      env: { ...process.env, HOMEBREW_NO_AUTO_UPDATE: "1" },
    });
    toast.style = Toast.Style.Success;
    toast.title = "WireGuard tools installed";
    return true;
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Homebrew couldn't install wireguard-tools";
    toast.message = reason(error);
    return false;
  }
}

/**
 * Installs the helper, and the provider's key from `conf` (a WireGuard [Interface]), behind one
 * macOS password prompt. Deletes `download`, the file the key came from, once it's stored.
 * Resolves to whether it installed.
 */
export async function installHelper(conf?: string, download?: string) {
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: "Installing the VPN helper…",
  });
  const dir = await mkdtemp(join(tmpdir(), "vpn-switcher-"));
  try {
    // Root can't read ~/Downloads (macOS privacy protection), so hand over a copy of the key.
    const key = join(dir, "interface.conf");
    if (conf) writeFileSync(key, conf, { mode: 0o600 });
    await runAppleScript(
      `on run argv
        do shell script "/bin/bash " & quoted form of item 1 of argv & " " & quoted form of item 2 of argv & " " & quoted form of item 3 of argv & " " & quoted form of item 4 of argv with prompt "VPN Switcher wants to install its VPN helper." with administrator privileges
      end run`,
      [
        join(environment.assetsPath, "helper/install.sh"),
        userInfo().username,
        provider().id,
        conf ? key : "",
      ],
      // No time limit: the password prompt waits for the user.
      { timeout: 0 },
    );
    if (download) unlinkSync(download);
    toast.style = Toast.Style.Success;
    toast.title = "Ready to connect";
    toast.message = conf
      ? `Your key is stored for root only${download ? ", and the download is deleted" : ""}`
      : undefined;
    return true;
  } catch (error) {
    const cancelled = String(error).includes("-128");
    toast.style = cancelled ? Toast.Style.Success : Toast.Style.Failure;
    toast.title = cancelled
      ? "Install cancelled"
      : "Couldn't install the helper";
    toast.message = cancelled ? undefined : reason(error);
    return false;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

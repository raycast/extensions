import {
  Color,
  LaunchType,
  LocalStorage,
  Toast,
  environment,
  launchCommand,
  showHUD,
  showToast,
} from "@raycast/api";
import { executeSQL, runAppleScript, showFailureToast } from "@raycast/utils";
import { execFile } from "node:child_process";
import {
  existsSync,
  readFileSync,
  readdirSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { homedir, tmpdir, userInfo } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const container = join(
  homedir(),
  "Library/Containers/ch.protonvpn.mac/Data/Library",
);
// The Proton VPN app's own server list, with the loads and scores from its last download.
const DB = join(container, "Application Support/database.sqlite");
const HELPER = "/usr/local/libexec/protonvpn/protonvpn-wg";
/** Bump with assets/helper/protonvpn-wg; an older installed helper asks to be updated. */
const HELPER_VERSION = "5";
const PREFIXES = ["/opt/homebrew", "/usr/local"];
export const KEY_PAGE = "https://account.proton.me/vpn/WireGuard";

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

// ---- Countries

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
const iso = (code: string) => (code === "UK" ? "GB" : code);
export const countryName = (code: string) => regionNames.of(iso(code)) ?? code;
export const loadColor = (load: number) =>
  load < 50 ? Color.Green : load < 80 ? Color.Yellow : Color.Red;
export const flag = (code: string) =>
  String.fromCodePoint(...[...iso(code)].map((c) => 0x1f1a5 + c.charCodeAt(0)));

// ---- Servers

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

/** The fastest server in each country, fastest country first. */
export async function bestServers(): Promise<Server[]> {
  return sqlite<Server>(
    `select name, country, city, load, ip, key from (${await ranked()}) where rank = 1 order by score`,
  );
}

/** Round trip to `ip` in ms, measured outside the tunnel; Infinity when it doesn't answer. */
async function ping(ip: string, ifname?: string) {
  const args = ["-c", "3", "-i", "0.2", "-t", "1", "-q", ip];
  const { stdout } = await run(
    "/sbin/ping",
    ifname ? ["-b", ifname, ...args] : args,
  ).catch((error) => ({ stdout: String(error.stdout ?? "") }));
  const avg = stdout.match(/= [\d.]+\/([\d.]+)\//)?.[1];
  return avg ? Number(avg) : Infinity;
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

/**
 * The machine with the lowest ping from here among the country's 8 best by Proton's score (which
 * weighs load), skipping `exclude`. Many logical servers share one machine: each counts once, under
 * its best name. Undefined when the country has no other server.
 */
async function fastestIn(country: string, exclude?: string) {
  if (!/^[A-Z]{2}$/.test(country)) return undefined;
  const rows = await sqlite<Server>(
    `select name, country, city, load, ip, key from (${await ranked()}) where country = '${country}' order by rank`,
  );
  const seen = new Set<string>(exclude ? [exclude] : []);
  const candidates = rows
    .filter((s) => !seen.has(s.ip) && seen.add(s.ip))
    .slice(0, 8);
  const ifname = await physicalInterface();
  const timed = await Promise.all(
    candidates.map(async (s) => ({ ...s, ms: await ping(s.ip, ifname) })),
  );
  // Stable sort: servers that don't answer keep Proton's order.
  return timed.sort((a, b) => (a.ms === b.ms ? 0 : a.ms < b.ms ? -1 : 1))[0];
}

/** Switches to the fastest other server in the connected country, for when this one is slow or full. */
export async function switchServer(ip: string, country: string) {
  const server = await fastestIn(country, ip);
  if (server) return connect(server);
  await showHUD(`No other server in ${countryName(country)}`);
  return false;
}

export async function serverByIp(ip: string) {
  if (!/^[0-9.]+$/.test(ip)) return undefined;
  const [server] = await sqlite<
    Pick<Server, "name" | "country" | "city" | "load">
  >(
    `select l.name, l.exitCountryCode as country, l.city, s.load from endpoint e join logical l on l.id = e.logicalId left join logicalStatus s on s.logicalId = l.id where e.entryIP = '${ip}' limit 1`,
  );
  return server;
}

// ---- Tunnel

const helper = (...args: string[]) =>
  run("/usr/bin/sudo", ["-n", HELPER, ...args]).then((r) => r.stdout.trim());

/** IP of the connected server, or "" when off. */
export const connectedIp = () => helper("status").catch(() => "");

/**
 * Proton's menu bar glyph with the country's flag in its badge, for light and dark menu bars;
 * dimmed while connecting. Drawn once per country by macOS (JavaScript for Automation), then cached.
 */
/** The countries in assets/flags.png, in order (flags from flag-icons, MIT). */
const FLAGS =
  "ad ae af al am ao ar at au az ba bd be bg bh bn bo br bt by ca cd ch ci cl cm cn co cr cu cy cz de dk do dz ec ee eg er es et fi fr ga gb ge gh gl gn gr gt hk hn hr ht hu id ie il in iq is it jm jo jp ke kg kh km kr kw kz la lb li lk lt lu lv ly ma mc md me mk mm mn mo mr mt mu mx my mz ng ni nl no np nz om pa pe pg ph pk pl pr ps pt py qa ro rs ru rw sa sd se sg si sk sn so ss sv sy td tg th tj tm tn tr tw tz ua ug us uy uz ve vn xk ye za zw";

export async function flagIcon(country: string, dim = false) {
  const dir = join(environment.supportPath, "icons");
  const base = join(dir, `${country}${dim ? "-dim" : ""}-v5`);
  const index = FLAGS.split(" ").indexOf(iso(country).toLowerCase());
  const icon = { light: `${base}-light.png`, dark: `${base}-dark.png` };
  if (!existsSync(icon.light) || !existsSync(icon.dark)) {
    await mkdir(dir, { recursive: true });
    await runAppleScript(
      readFileSync(join(environment.assetsPath, "flag-icon.js"), "utf8"),
      [
        join(environment.assetsPath, "proton-on.png"),
        index >= 0 ? join(environment.assetsPath, "flags.png") : flag(country),
        base,
        dim ? "1" : "0",
        String(index),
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
  if (text.includes("no handshake"))
    return "The server didn't answer. Try another country.";
  if (text.includes("password is required") || text.includes("no key"))
    return "Finish setup in Connect VPN first.";
  return text.trim().split("\n").pop() ?? text;
}

/** The city, or the server's name when Proton gives none. */
const place = (s: Server) => s.city || s.name;

/**
 * Connects to the fastest server in `pick`'s country, measured by ping, or to `pick` itself once
 * measured. Reports progress and failure itself; resolves to whether it connected.
 */
export async function connect(pick: Server) {
  const where = `${flag(pick.country)} ${countryName(pick.country)}`;
  // A menu bar launched in the background can't show toasts; its icon shows the progress instead.
  const toast =
    environment.launchType === LaunchType.Background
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
    await helper("up", server.ip, server.key);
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
  ready: boolean;
  app: boolean;
  tools: boolean;
  brew?: string;
  installed: boolean;
  /** Installed, but older than this extension's helper. */
  outdated: boolean;
  /** A Proton WireGuard config waiting in Downloads. */
  config?: string;
};

const findBin = (name: string) =>
  PREFIXES.map((p) => `${p}/bin/${name}`).find(existsSync);

function downloadedConfig() {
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

export async function checkSetup(): Promise<Setup> {
  const [installed, version] = await Promise.all([
    helper("status").then(
      () => true,
      () => false,
    ),
    helper("version").catch(() => ""),
  ]);
  const outdated = installed && version !== HELPER_VERSION;
  const app = existsSync(DB);
  return {
    ready: installed && !outdated && app,
    outdated,
    app,
    tools: installed || (!!findBin("wg") && !!findBin("wireguard-go")),
    brew: findBin("brew"),
    installed,
    config: installed ? undefined : downloadedConfig(),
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

/** Installs the helper, and the key from `config`, behind one macOS password prompt. */
export async function installHelper(config?: string) {
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: "Installing the VPN helper…",
  });
  const dir = await mkdtemp(join(tmpdir(), "protonvpn-"));
  try {
    // Root can't read ~/Downloads (macOS privacy protection), so hand over only the key section.
    const key = join(dir, "interface.conf");
    if (config)
      writeFileSync(key, readFileSync(config, "utf8").split(/^\[Peer\]/m)[0], {
        mode: 0o600,
      });
    await runAppleScript(
      `on run argv
        do shell script "/bin/bash " & quoted form of item 1 of argv & " " & quoted form of item 2 of argv & " " & quoted form of item 3 of argv with prompt "Proton VPN for Raycast wants to install its VPN helper." with administrator privileges
      end run`,
      [
        join(environment.assetsPath, "helper/install.sh"),
        userInfo().username,
        config ? key : "",
      ],
      // No time limit: the password prompt waits for the user.
      { timeout: 0 },
    );
    if (config) unlinkSync(config);
    toast.style = Toast.Style.Success;
    toast.title = "Ready to connect";
    toast.message = config
      ? "Your key is stored for root only, and the download is deleted"
      : undefined;
  } catch (error) {
    const cancelled = String(error).includes("-128");
    toast.style = cancelled ? Toast.Style.Success : Toast.Style.Failure;
    toast.title = cancelled
      ? "Install cancelled"
      : "Couldn't install the helper";
    toast.message = cancelled ? undefined : reason(error);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

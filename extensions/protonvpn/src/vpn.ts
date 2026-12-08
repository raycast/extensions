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
import { mkdtemp, rm } from "node:fs/promises";
import { homedir, tmpdir, userInfo } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const container = join(
  homedir(),
  "Library/Containers/ch.protonvpn.mac/Data/Library",
);
// The Proton VPN app's own server list; it refreshes loads every 15 minutes while it runs.
const DB = join(container, "Application Support/database.sqlite");
const HELPER = "/usr/local/libexec/protonvpn/protonvpn-wg";
/** Bump with assets/helper/protonvpn-wg; an older installed helper asks to be updated. */
const HELPER_VERSION = "4";
const PREFIXES = ["/opt/homebrew", "/usr/local"];
export const KEY_PAGE = "https://account.proton.me/vpn/WireGuard";

export type Server = {
  name: string;
  country: string;
  city: string | null;
  load: number;
  ip: string;
  key: string;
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
 * The fastest server in each country, fastest country first. Proton's own pick: the lowest score
 * among servers that are online, in your plan, and not Secure Core (1), Tor (2) or restricted (32).
 */
export async function bestServers(): Promise<Server[]> {
  return sqlite<Server>(`
    select name, country, city, load, ip, key from (
      select l.name, l.exitCountryCode as country, l.city, s.score, s.load, e.entryIP as ip, e.x25519PublicKey as key,
        row_number() over (partition by l.exitCountryCode order by s.score) as rank
      from logical l join logicalStatus s on s.logicalId = l.id join endpoint e on e.logicalId = l.id
      where s.status = 1 and e.status = 1 and l.tier <= ${await userTier()} and l.feature & 35 = 0
        and l.gatewayName is null and e.x25519PublicKey is not null
    ) where rank = 1 order by score`);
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

/** Minutes since the Proton app last refreshed server loads. */
export const loadsAgeMinutes = () =>
  (Date.now() -
    Math.max(
      ...[DB, `${DB}-wal`].map(
        (f) => statSync(f, { throwIfNoEntry: false })?.mtimeMs ?? 0,
      ),
    )) /
  60000;

export const refreshLoads = () =>
  run("/usr/bin/open", ["-g", "-j", "-b", "ch.protonvpn.mac"]);

let refreshed = false;
/**
 * Opens the Proton app hidden when its loads are over an hour old, once per run, so they refresh
 * without the user doing anything. Returns whether it did.
 */
export function refreshIfStale() {
  if (
    refreshed ||
    loadsAgeMinutes() < 60 ||
    !getPreferenceValues<Preferences>().refreshLoads
  )
    return false;
  refreshed = true;
  refreshLoads().catch(() => undefined);
  return true;
}

// ---- Tunnel

const helper = (...args: string[]) =>
  run("/usr/bin/sudo", ["-n", HELPER, ...args]).then((r) => r.stdout.trim());

/** IP of the connected server, or "" when off. */
export const connectedIp = () => helper("status").catch(() => "");

const refreshMenuBar = () =>
  launchCommand({ name: "menu-bar", type: LaunchType.Background }).catch(
    () => undefined,
  );

function reason(error: unknown) {
  const text = String((error as { stderr?: string }).stderr || error);
  if (text.includes("no handshake"))
    return "The server didn't answer. Try another country.";
  if (text.includes("password is required") || text.includes("no key"))
    return "Finish setup in Connect VPN first.";
  return text.trim().split("\n").pop() ?? text;
}

/** Connects, reporting progress and failure itself; resolves to whether it connected. */
export async function connect(server: Server) {
  const where = `${flag(server.country)} ${countryName(server.country)}`;
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: `Connecting to ${where}…`,
    message: server.name,
  });
  try {
    await helper("up", server.ip, server.key);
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
      `Connected to ${where} · ${server.name} · ${server.load}% load`,
    );
    return true;
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = `Couldn't connect to ${countryName(server.country)}`;
    toast.message = reason(error);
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

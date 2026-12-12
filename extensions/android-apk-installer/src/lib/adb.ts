import { getPreferenceValues } from "@raycast/api";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import os from "node:os";
import { commandEnv, isPortOpen, run, RunResult, tail } from "./exec";

export const ADB_INSTALL_COMMAND = "brew install --cask android-platform-tools";
export const HOMEBREW_INSTALL_COMMAND =
  '/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"';

const ADB_CANDIDATES = [
  "/opt/homebrew/bin/adb",
  "/usr/local/bin/adb",
  `${os.homedir()}/Library/Android/sdk/platform-tools/adb`,
];
const BREW_CANDIDATES = ["/opt/homebrew/bin/brew", "/usr/local/bin/brew"];

export function findBrew(): string | undefined {
  return BREW_CANDIDATES.find((candidate) => existsSync(candidate));
}

/** Finds adb. Throws if the ADB Path preference points to a missing file; returns undefined if adb isn't installed. */
export function findAdb(): string | undefined {
  const { adbPath } = getPreferenceValues<Preferences>();
  if (adbPath) {
    if (!existsSync(adbPath)) throw new Error(`ADB Path in preferences doesn't exist: ${adbPath}`);
    return adbPath;
  }
  return ADB_CANDIDATES.find((candidate) => existsSync(candidate));
}

/** Like findAdb, but throws a readable error when adb is missing. */
export function requireAdb(): string {
  const adb = findAdb();
  if (!adb) throw new Error("ADB isn't installed. Open Android Devices to install it with Homebrew.");
  return adb;
}

const ADB_SERVER_PORT = 5037;

/*
 * On recent macOS, the adb server that `adb` starts by itself (it detaches into a background
 * daemon) is denied local network access, so `adb connect` fails with "No route to host" even
 * though the device answers. The same server started with `adb nodaemon server` is allowed.
 * So the extension starts the server itself, that way, before any adb command.
 */
function spawnServer(adb: string) {
  const child = spawn(adb, ["nodaemon", "server"], { env: commandEnv(), detached: true, stdio: "ignore" });
  child.on("error", () => undefined);
  child.unref();
}

async function waitForServer(running: boolean, timeoutMs = 5000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if ((await isPortOpen("127.0.0.1", ADB_SERVER_PORT, 300)) === running) return true;
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  return false;
}

let serverReady: Promise<void> | undefined;

/** Starts the adb server (attached mode) unless one is already running. */
function ensureServer(adb: string): Promise<void> {
  serverReady ??= (async () => {
    if (await isPortOpen("127.0.0.1", ADB_SERVER_PORT, 300)) return;
    spawnServer(adb);
    if (!(await waitForServer(true))) throw new Error("The adb server didn't start.");
  })().catch((error) => {
    serverReady = undefined;
    throw error;
  });
  return serverReady;
}

/** Replaces a running adb server (e.g. a background one started by another app) with an attached one. */
async function restartServer(adb: string): Promise<void> {
  serverReady = undefined;
  await run(adb, ["kill-server"], 10_000).catch(() => undefined);
  await waitForServer(false, 3000);
  await ensureServer(adb);
}

/** Runs an adb command that needs the server. */
function adbRun(adb: string, args: string[], timeoutMs?: number): Promise<RunResult> {
  return ensureServer(adb).then(() => run(adb, args, timeoutMs));
}

export async function adbVersion(adb: string): Promise<string> {
  const { stdout } = await run(adb, ["version"], 10_000);
  const version = stdout.match(/^Version (\S+)/m)?.[1];
  return version ? `Version ${version.split("-")[0]}` : (stdout.split("\n")[0] ?? "");
}

export type DeviceState = "device" | "unauthorized" | "authorizing" | "offline" | "connecting" | "missing";

export interface AdbDevice {
  serial: string;
  state: DeviceState;
  /** Model from `adb devices -l`, e.g. "Pixel_8" (only once the device is authorized). */
  model?: string;
  /** Connected with a cable (or an emulator), not over the network. */
  isUsb: boolean;
}

/** Everything `adb devices -l` lists. Network devices use "host:port" as serial. */
export async function listDevicesDetailed(adb: string): Promise<AdbDevice[]> {
  const { stdout } = await adbRun(adb, ["devices", "-l"], 10_000);
  const devices: AdbDevice[] = [];
  for (const line of stdout.split("\n").slice(1)) {
    const match = line.match(/^(\S+)\s+(\S+)(.*)$/);
    if (!match) continue;
    const [, serial, state, rest] = match;
    devices.push({
      serial,
      state: state as DeviceState,
      model: rest.match(/\bmodel:(\S+)/)?.[1]?.replace(/_/g, " "),
      isUsb: !serial.includes(":") && !serial.includes("._adb-tls"),
    });
  }
  return devices;
}

/** Serial → state. */
export async function listDevices(adb: string): Promise<Record<string, DeviceState>> {
  return Object.fromEntries((await listDevicesDetailed(adb)).map((device) => [device.serial, device.state]));
}

async function stateOf(adb: string, address: string): Promise<DeviceState> {
  return (await listDevices(adb))[address] ?? "missing";
}

/** `adb connect`. Resolves with the device state (usually "device" or "unauthorized"), throws if unreachable. */
export async function connect(adb: string, address: string): Promise<DeviceState> {
  let state = await connectOnce(adb, address);
  if (state === "offline") {
    // A stale connection from before the device slept or changed networks: drop it and try once more.
    await adbRun(adb, ["disconnect", address], 10_000);
    state = await connectOnce(adb, address);
  }
  if (state === "missing" || state === "offline") {
    throw new Error(`${address} didn't answer. Turn on USB/network debugging on the device.`);
  }
  return state;
}

async function connectOnce(adb: string, address: string, retried = false): Promise<DeviceState> {
  const { stdout, stderr } = await adbRun(adb, ["connect", address], 20_000);
  const output = `${stdout}\n${stderr}`;
  if (/failed to authenticate/i.test(output))
    return (await stateOf(adb, address)) === "device" ? "device" : "unauthorized";
  if (/no route to host/i.test(output) && (await isReachable(address))) {
    // The device answers, but adb can't reach it: the running server is blocked from the local network.
    if (!retried) {
      await restartServer(adb);
      return connectOnce(adb, address, true);
    }
    throw new Error(
      "macOS is blocking ADB from your local network. Turn on Raycast in System Settings → Privacy & Security → Local Network, then try again.",
    );
  }
  if (/cannot connect|failed to connect|unable to connect|refused|no route|timed out|cannot resolve/i.test(output)) {
    throw new Error(friendlyConnectError(output, address));
  }
  return stateOf(adb, address);
}

/** Whether the device accepts TCP connections on its ADB port, checked from Raycast itself. */
async function isReachable(address: string): Promise<boolean> {
  const separator = address.lastIndexOf(":");
  if (separator < 0) return false;
  return isPortOpen(address.slice(0, separator), Number(address.slice(separator + 1)), 2000);
}

function friendlyConnectError(output: string, address: string): string {
  if (/refused/i.test(output)) return `${address} refused the connection. Turn on USB/network debugging on the device.`;
  if (/timed out|no route/i.test(output))
    return `${address} isn't reachable. Check that the device is on and on the same network.`;
  return tail(output);
}

/** Waits until the "Allow USB debugging?" prompt on the device is accepted. */
export async function waitUntilAuthorized(
  adb: string,
  address: string,
  isUsb = false,
  timeoutMs = 90_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const state = await stateOf(adb, address);
    if (state === "device") return;
    if (!isUsb && (state === "missing" || state === "offline")) await adbRun(adb, ["connect", address], 20_000);
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  throw new Error("Debugging wasn't allowed on the device in time. Connect again and choose Allow on the device.");
}

export async function disconnect(adb: string, address: string): Promise<void> {
  await adbRun(adb, ["disconnect", address], 10_000);
}

/** `adb pair` for devices that use Wireless debugging with a pairing code (Android 11+ / newer Google TV). */
export async function pair(adb: string, address: string, code: string): Promise<void> {
  const { stdout, stderr } = await adbRun(adb, ["pair", address, code], 30_000);
  const output = `${stdout}\n${stderr}`;
  if (/successfully paired/i.test(output)) return;
  throw new Error(tail(output) || "Pairing failed. Check the code and address on the device.");
}

export type DeviceKind = "tv" | "phone" | "tablet" | "watch" | "car";

export interface DeviceProps {
  serial?: string;
  manufacturer?: string;
  model?: string;
  /** Name set on the device (in its settings), e.g. "Living Room TV" or "Pixel 8". */
  deviceName?: string;
  kind?: DeviceKind;
}

export async function getDeviceProps(adb: string, address: string): Promise<DeviceProps> {
  const { stdout, code } = await adbRun(
    adb,
    [
      "-s",
      address,
      "shell",
      "getprop ro.serialno; getprop ro.product.manufacturer; getprop ro.product.model; settings get global device_name; getprop ro.build.characteristics; pm list features",
    ],
    15_000,
  );
  if (code !== 0) return {};
  const [serial, manufacturer, model, deviceName, characteristics, ...features] = stdout
    .split("\n")
    .map((line) => clean(line));
  return { serial, manufacturer, model, deviceName, kind: deviceKind(characteristics ?? "", features) };
}

/** What kind of device this is, from its build characteristics and system features. */
function deviceKind(characteristics: string, features: (string | undefined)[]): DeviceKind {
  const has = (feature: string) => features.includes(`feature:${feature}`);
  const traits = characteristics.split(",");
  if (has("android.software.leanback") || has("android.hardware.type.television") || traits.includes("tv")) return "tv";
  if (has("android.hardware.type.watch") || traits.includes("watch")) return "watch";
  if (has("android.hardware.type.automotive") || traits.includes("automotive")) return "car";
  if (traits.includes("tablet")) return "tablet";
  return "phone";
}

function clean(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed && trimmed !== "null" && trimmed !== "unknown" ? trimmed : undefined;
}

export interface InstallOptions {
  allowDowngrade: boolean;
  grantPermissions: boolean;
}

/** `adb install -r`. Throws with a readable reason when the device rejects the APK. */
export async function installApk(adb: string, address: string, apk: string, options: InstallOptions): Promise<void> {
  const args = ["-s", address, "install", "-r"];
  if (options.allowDowngrade) args.push("-d");
  if (options.grantPermissions) args.push("-g");
  args.push(apk);

  const { stdout, stderr, code } = await adbRun(adb, args, 20 * 60_000);
  const output = `${stdout}\n${stderr}`;
  if (code === 0 && /^Success/m.test(output)) return;

  const failure = output.match(/Failure \[([^\]]+)\]/)?.[1] ?? output.match(/(INSTALL_[A-Z_]+[^\n]*)/)?.[1];
  if (!failure) throw new Error(tail(output) || `adb exited with code ${code}`);
  throw new InstallError(failure);
}

export type InstallFailureKind = "signature" | "downgrade" | "other";

/** The device rejected the APK. `kind` tells whether a retry (uninstall first, or allow downgrade) can fix it. */
export class InstallError extends Error {
  readonly kind: InstallFailureKind;
  /** Package name, when adb reports it (signature mismatches do). */
  readonly packageName?: string;

  constructor(failure: string) {
    super(explainInstallFailure(failure));
    this.name = "InstallError";
    this.kind = /UPDATE_INCOMPATIBLE|INCONSISTENT_CERTIFICATES/.test(failure)
      ? "signature"
      : /VERSION_DOWNGRADE/.test(failure)
        ? "downgrade"
        : "other";
    this.packageName = failure.match(/(?:Existing package|Package) ([\w.]+) /)?.[1];
  }
}

const INSTALL_FAILURES: [RegExp, string][] = [
  [/VERSION_DOWNGRADE/, "A newer version is already installed on the device."],
  [/UPDATE_INCOMPATIBLE|INCONSISTENT_CERTIFICATES/, "The installed app was signed with a different key."],
  [
    /NO_MATCHING_ABIS/,
    "This APK isn't built for the device's processor. Get the armeabi-v7a/arm64 or universal build.",
  ],
  [/OLDER_SDK|DEPRECATED_SDK_VERSION/, "This APK doesn't support the Android version on the device."],
  [/INSUFFICIENT_STORAGE/, "There isn't enough free space on the device."],
  [/MISSING_SPLIT/, "This app needs split APKs, which aren't supported. Choose a standalone (universal) APK."],
  [/USER_RESTRICTED|VERIFICATION_FAILURE/, "The device blocked the install. Check the prompt on the device."],
];

function explainInstallFailure(code: string): string {
  return INSTALL_FAILURES.find(([pattern]) => pattern.test(code))?.[1] ?? code;
}

/** `adb uninstall`. Removes the app and its data from the device. */
export async function uninstallPackage(adb: string, address: string, packageName: string): Promise<void> {
  const { stdout, stderr } = await adbRun(adb, ["-s", address, "uninstall", packageName], 2 * 60_000);
  const output = `${stdout}\n${stderr}`;
  if (/^Success/m.test(output)) return;
  throw new Error(output.match(/Failure \[([^\]]+)\]/)?.[1] ?? (tail(output) || `Couldn't uninstall ${packageName}`));
}

/** MAC address of a host on the local network, from the ARP cache (filled by any recent connection). */
export async function macAddressOf(host: string): Promise<string | undefined> {
  const { stdout } = await run("/usr/sbin/arp", ["-n", host], 5_000).catch(() => ({ stdout: "" }));
  const mac = stdout.match(/ at ([0-9a-f]{1,2}(?::[0-9a-f]{1,2}){5}) /i)?.[1];
  return mac ? normalizeMac(mac) : undefined;
}

/** MAC → IP for everything in the ARP cache. */
export async function arpTable(): Promise<Record<string, string>> {
  const { stdout } = await run("/usr/sbin/arp", ["-an"], 5_000).catch(() => ({ stdout: "" }));
  const table: Record<string, string> = {};
  for (const line of stdout.split("\n")) {
    const match = line.match(/\((\d+\.\d+\.\d+\.\d+)\) at ([0-9a-f]{1,2}(?::[0-9a-f]{1,2}){5}) /i);
    if (match) table[normalizeMac(match[2])] = match[1];
  }
  return table;
}

function normalizeMac(mac: string): string {
  return mac
    .toLowerCase()
    .split(":")
    .map((part) => part.padStart(2, "0"))
    .join(":");
}

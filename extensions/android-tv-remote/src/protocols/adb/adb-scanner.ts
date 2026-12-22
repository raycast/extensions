import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { CURATED_TV_APPS } from "../../core/app-catalog";

const execFileAsync = promisify(execFile);

export interface ScannedTvApp {
  packageId: string;
  activityName?: string;
  name: string;
  iconUrl?: string;
  /** Self-contained base64 PNG/JPEG icon (`data:image/...;base64,...`) for 0ms widescreen banner compositing */
  iconDataUri?: string;
  sonyLaunchUri?: string;
  appLinkUri?: string;
  castAppId?: string;
  source: "adb" | "sony_rest";
  scannedAt: number;
}

const SYSTEM_PACKAGE_EXCLUDES = new Set([
  "com.android.tv.settings",
  "com.google.android.tv.remote.service",
  "com.google.android.katniss",
  "com.google.android.tungsten.setupwraith",
  "com.google.android.backdrop",
  "com.google.android.tvrecommendations",
  "com.google.android.apps.tv.launcherx",
  "com.google.android.leanbacklauncher",
  "com.android.systemui",
  "com.android.settings",
  "com.android.providers.downloads.ui",
  "com.android.traceur",
]);

export function resolveAdbBinaryPath(customPath?: string): string | undefined {
  const expandedCustom = customPath?.trim().replace(/^~(?=$|\/)/, os.homedir());
  const candidates = [
    expandedCustom,
    process.env.ANDROID_HOME ? path.join(process.env.ANDROID_HOME, "platform-tools", "adb") : undefined,
    process.env.ANDROID_SDK_ROOT ? path.join(process.env.ANDROID_SDK_ROOT, "platform-tools", "adb") : undefined,
    path.join(os.homedir(), "Library", "Android", "sdk", "platform-tools", "adb"),
    "/opt/homebrew/bin/adb",
    "/usr/local/bin/adb",
    "/opt/local/bin/adb",
  ].filter((p): p is string => Boolean(p));

  for (const p of candidates) {
    try {
      if (fs.existsSync(p) && fs.statSync(p).isFile()) {
        return p;
      }
    } catch {
      // Ignore
    }
  }
  return undefined;
}

async function runAdb(adbPath: string, args: string[], timeoutMs = 8000): Promise<{ stdout: string; stderr: string }> {
  const { stdout, stderr } = await execFileAsync(adbPath, args, {
    timeout: timeoutMs,
    maxBuffer: 4 * 1024 * 1024,
  });
  return { stdout: stdout.trim(), stderr: stderr.trim() };
}

function browseAdbMdnsPort(
  serviceType: "_adb-tls-pairing._tcp" | "_adb-tls-connect._tcp",
  targetIp: string
): Promise<number | undefined> {
  return new Promise((resolve) => {
    let stdout = "";
    let proc: ReturnType<typeof spawn> | null = null;
    try {
      proc = spawn("/usr/bin/dns-sd", ["-t", "1", "-B", serviceType, "local."], {
        stdio: ["ignore", "pipe", "ignore"],
      });
    } catch {
      resolve(undefined);
      return;
    }

    proc.stdout?.on("data", (c: Buffer) => {
      stdout += c.toString("utf8");
    });

    proc.on("close", async () => {
      const instances: string[] = [];
      for (const line of stdout.split("\n")) {
        const m = line.match(/\sAdd\s+\d+\s+\d+\s+\S+\s+\S+\s+(.+)$/);
        if (m?.[1]) instances.push(m[1].trim());
      }
      for (const inst of instances) {
        try {
          const { stdout: lOut } = await execFileAsync(
            "/usr/bin/dns-sd",
            ["-t", "1", "-L", inst, serviceType, "local."],
            { timeout: 1800 }
          );
          const reach = lOut.match(/can be reached at\s+([^\s:]+):(\d+)/);
          if (!reach) continue;
          const host = reach[1];
          const port = parseInt(reach[2], 10);
          const { stdout: gOut } = await execFileAsync("/usr/bin/dns-sd", ["-t", "1", "-G", "v4", host], {
            timeout: 1800,
          });
          if (gOut.includes(targetIp) && port > 0) {
            resolve(port);
            return;
          }
        } catch {
          // Ignore lookup timeout
        }
      }
      resolve(undefined);
    });

    proc.on("error", () => resolve(undefined));
  });
}

function checkTcpOpen(ip: string, port: number, timeoutMs = 600): Promise<boolean> {
  return new Promise((resolve) => {
    const sock = net.connect({ host: ip, port });
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      sock.destroy();
      resolve(ok);
    };
    sock.setTimeout(timeoutMs, () => finish(false));
    sock.once("connect", () => finish(true));
    sock.once("error", () => finish(false));
  });
}

export async function discoverAdbPortsForTv(
  tvIp: string
): Promise<{ pairingPort?: number; connectPort?: number; hasPort5555: boolean }> {
  const [pairingPort, connectPort, hasPort5555] = await Promise.all([
    browseAdbMdnsPort("_adb-tls-pairing._tcp", tvIp),
    browseAdbMdnsPort("_adb-tls-connect._tcp", tvIp),
    checkTcpOpen(tvIp, 5555, 550),
  ]);
  return { pairingPort, connectPort, hasPort5555 };
}

export async function pairWirelessAdb(
  adbPath: string,
  tvIp: string,
  pairingPort: number,
  pairingCode: string
): Promise<void> {
  const cleanCode = pairingCode.replace(/[\s-]/g, "");
  if (!/^\d{6}$/.test(cleanCode)) {
    throw new Error("Wireless Debugging pairing code must be 6 digits.");
  }
  const { stdout, stderr } = await runAdb(adbPath, ["pair", `${tvIp}:${pairingPort}`, cleanCode], 10000);
  const combined = `${stdout}\n${stderr}`;
  if (!combined.toLowerCase().includes("successfully paired")) {
    throw new Error(combined.trim() || `ADB pairing failed with ${tvIp}:${pairingPort}`);
  }
}

export async function ensureAdbConnected(
  adbPath: string,
  tvIp: string,
  preferredPort?: number
): Promise<{ serial: string; port: number }> {
  const portsToTry: number[] = [];
  if (preferredPort && preferredPort > 0) portsToTry.push(preferredPort);

  const mdnsPort = await browseAdbMdnsPort("_adb-tls-connect._tcp", tvIp);
  if (mdnsPort && !portsToTry.includes(mdnsPort)) portsToTry.push(mdnsPort);
  if (!portsToTry.includes(5555)) portsToTry.push(5555);

  let lastMessage = "";
  for (const port of portsToTry) {
    const serial = `${tvIp}:${port}`;
    try {
      const { stdout, stderr } = await runAdb(adbPath, ["connect", serial], 5000);
      const out = `${stdout} ${stderr}`.toLowerCase();
      if (out.includes("connected to") || out.includes("already connected")) {
        const stateRes = await runAdb(adbPath, ["-s", serial, "get-state"], 3500);
        if (stateRes.stdout.includes("device")) {
          return { serial, port };
        }
      }
      if (out.includes("unauthorized") || out.includes("failed to authenticate")) {
        throw new Error("Look at your TV screen and click 'Allow' on the Debugging prompt, then run Scan again.");
      }
      lastMessage = `${stdout} ${stderr}`.trim();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("Allow")) throw err;
      lastMessage = msg;
    }
  }

  throw new Error(
    lastMessage ||
      `Could not connect via ADB to ${tvIp}. Enable Developer Options → Wireless Debugging (or USB Debugging) on your TV.`
  );
}

function humanizePackageId(packageId: string): string {
  const known = CURATED_TV_APPS.find(
    (a) => a.packageId === packageId || (a.legacyPackageIds && a.legacyPackageIds.includes(packageId))
  );
  if (known) return known.name;

  const segments = packageId
    .split(".")
    .filter(
      (s) =>
        !["com", "org", "net", "tv", "in", "co", "app", "apps", "android", "google", "livingroom", "atv"].includes(
          s.toLowerCase()
        )
    );
  const raw = segments[segments.length - 1] || packageId.split(".").pop() || packageId;
  return raw
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

async function fetchImageAsDataUri(url: string): Promise<string | undefined> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 1800);
    const res = await fetch(url, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return undefined;
    const mime = (res.headers.get("content-type") || "image/png").split(";")[0].trim();
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length === 0 || buf.length > 250_000) return undefined;
    return `data:${mime};base64,${buf.toString("base64")}`;
  } catch {
    return undefined;
  }
}

export async function tryScanSonyBraviaApps(tvIp: string, psk?: string): Promise<ScannedTvApp[]> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 1400);
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (psk?.trim()) headers["X-Auth-PSK"] = psk.trim();

    const res = await fetch(`http://${tvIp}/sony/appControl`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        method: "getApplicationList",
        id: 60,
        params: [],
        version: "1.0",
      }),
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return [];

    const json = (await res.json()) as {
      result?: Array<Array<{ title?: string; uri?: string; icon?: string }>>;
    };
    const rawList = json.result?.[0];
    if (!Array.isArray(rawList) || rawList.length === 0) return [];

    const now = Date.now();
    const items = await Promise.all(
      rawList
        .filter((item) => Boolean(item.title && item.uri))
        .map(async (item) => {
          const pkgMatch = item.uri?.match(
            /com\.[a-zA-Z0-9_.]+|org\.[a-zA-Z0-9_.]+|tv\.[a-zA-Z0-9_.]+|in\.[a-zA-Z0-9_.]+/
          );
          const pkg = pkgMatch?.[0] ?? item.uri!;
          const curated = CURATED_TV_APPS.find((a) => a.packageId === pkg || a.legacyPackageIds?.includes(pkg));
          const iconDataUri = item.icon ? await fetchImageAsDataUri(item.icon) : undefined;
          return {
            packageId: pkg,
            name: item.title!.trim(),
            iconUrl: item.icon || undefined,
            iconDataUri,
            sonyLaunchUri: item.uri,
            appLinkUri: curated?.appLinkUri,
            castAppId: curated?.castAppId,
            source: "sony_rest" as const,
            scannedAt: now,
          };
        })
    );

    return items.sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

export async function launchSonyBraviaApp(tvIp: string, sonyUri: string, psk?: string): Promise<boolean> {
  try {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (psk?.trim()) headers["X-Auth-PSK"] = psk.trim();
    const res = await fetch(`http://${tvIp}/sony/appControl`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        method: "setActiveApp",
        id: 601,
        params: [{ uri: sonyUri }],
        version: "1.0",
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function setSonyBraviaPower(tvIp: string, status: boolean, psk?: string): Promise<boolean> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 1200);
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (psk?.trim()) headers["X-Auth-PSK"] = psk.trim();
    const res = await fetch(`http://${tvIp}/sony/system`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        method: "setPowerStatus",
        id: 55,
        params: [{ status }],
        version: "1.0",
      }),
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    return res.ok;
  } catch {
    return false;
  }
}

export async function switchSonyBraviaHdmi(tvIp: string, hdmiPort1To4: number, psk?: string): Promise<boolean> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 1200);
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (psk?.trim()) headers["X-Auth-PSK"] = psk.trim();
    const res = await fetch(`http://${tvIp}/sony/avContent`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        method: "setPlayContent",
        id: 101,
        params: [{ uri: `extInput:hdmi?port=${hdmiPort1To4}` }],
        version: "1.0",
      }),
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    return res.ok;
  } catch {
    return false;
  }
}

export async function scanInstalledAppsViaAdb(
  adbPath: string,
  tvIp: string,
  preferredPort?: number
): Promise<{ apps: ScannedTvApp[]; connectedPort: number }> {
  const { serial, port } = await ensureAdbConnected(adbPath, tvIp, preferredPort);

  const [leanbackOut, launcherOut, thirdPartyOut] = await Promise.all([
    runAdb(adbPath, [
      "-s",
      serial,
      "shell",
      "cmd package query-activities --brief -a android.intent.action.MAIN -c android.intent.category.LEANBACK_LAUNCHER",
    ]).catch(() => ({ stdout: "" })),
    runAdb(adbPath, [
      "-s",
      serial,
      "shell",
      "cmd package query-activities --brief -a android.intent.action.MAIN -c android.intent.category.LAUNCHER",
    ]).catch(() => ({ stdout: "" })),
    runAdb(adbPath, ["-s", serial, "shell", "pm list packages -3"]).catch(() => ({ stdout: "" })),
  ]);

  const thirdPartySet = new Set<string>();
  for (const line of thirdPartyOut.stdout.split("\n")) {
    const pkg = line.replace(/^package:/, "").trim();
    if (pkg) thirdPartySet.add(pkg);
  }

  const componentByPkg = new Map<string, string>();
  const parseActivities = (raw: string) => {
    for (const line of raw.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed.includes("/") || trimmed.includes(" ") || trimmed.startsWith("priority=")) continue;
      const [pkg] = trimmed.split("/");
      if (!pkg || SYSTEM_PACKAGE_EXCLUDES.has(pkg)) continue;
      if (!componentByPkg.has(pkg)) {
        componentByPkg.set(pkg, trimmed);
      }
    }
  };

  parseActivities(leanbackOut.stdout);
  parseActivities(launcherOut.stdout);

  const keptEntries = Array.from(componentByPkg.entries()).filter(([pkg]) => {
    if (thirdPartySet.has(pkg)) return true;
    if (CURATED_TV_APPS.some((a) => a.packageId === pkg || a.legacyPackageIds?.includes(pkg))) return true;
    if (
      pkg.includes("youtube") ||
      pkg.includes("netflix") ||
      pkg.includes("amazon") ||
      pkg.includes("disney") ||
      pkg.includes("hotstar") ||
      pkg.includes("jio") ||
      pkg.includes("sony") ||
      pkg.includes("zee") ||
      pkg.includes("vending")
    ) {
      return true;
    }
    return false;
  });

  const now = Date.now();
  const apps: ScannedTvApp[] = keptEntries.map(([pkg, component]) => {
    const curated = CURATED_TV_APPS.find((a) => a.packageId === pkg || a.legacyPackageIds?.includes(pkg));
    return {
      packageId: pkg,
      activityName: component,
      name: curated?.name || humanizePackageId(pkg),
      appLinkUri: curated?.appLinkUri,
      castAppId: curated?.castAppId,
      source: "adb",
      scannedAt: now,
    };
  });

  apps.sort((a, b) => a.name.localeCompare(b.name));
  return { apps, connectedPort: port };
}

export async function launchScannedAppViaAdb(
  adbPath: string,
  tvIp: string,
  app: ScannedTvApp,
  preferredPort?: number
): Promise<{ connectedPort: number }> {
  const { serial, port } = await ensureAdbConnected(adbPath, tvIp, preferredPort);
  if (app.activityName) {
    await runAdb(adbPath, ["-s", serial, "shell", "am", "start", "-W", "-n", app.activityName], 5000);
  } else {
    await runAdb(
      adbPath,
      ["-s", serial, "shell", "monkey", "-p", app.packageId, "-c", "android.intent.category.LEANBACK_LAUNCHER", "1"],
      5000
    );
  }
  return { connectedPort: port };
}

/**
 * Injects arbitrary text (including passwords, uppercase, symbols, and spaces) via ADB `input text`
 * when Wireless ADB has already been paired for the TV.
 */
export async function sendTextViaAdb(
  adbPath: string,
  tvIp: string,
  text: string,
  adbPort: number,
  pressEnter = false
): Promise<void> {
  const serial = `${tvIp}:${adbPort}`;
  await runAdb(adbPath, ["connect", serial], 2200);

  const lines = text.replace(/\r\n/g, "\n").split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.length > 0) {
      // Inside single quotes for Android `sh`, every character is literal except `'` (`'\''`);
      // spaces are encoded as `%s` for Android's `input text` parser.
      const escaped = line.replace(/'/g, "'\\''").replace(/ /g, "%s");
      await runAdb(adbPath, ["-s", serial, "shell", `input text '${escaped}'`], 5000);
    }
    if (i < lines.length - 1) {
      await runAdb(adbPath, ["-s", serial, "shell", "input", "keyevent", "66"], 2500);
    }
  }
  if (pressEnter) {
    await runAdb(adbPath, ["-s", serial, "shell", "input", "keyevent", "66"], 2500);
  }
}

export async function openUrlViaAdb(
  adbPath: string,
  tvIp: string,
  url: string,
  adbPort: number,
  packageName?: string
): Promise<void> {
  const serial = `${tvIp}:${adbPort}`;
  await runAdb(adbPath, ["connect", serial], 2200);
  const args = ["-s", serial, "shell", "am", "start", "-W", "-a", "android.intent.action.VIEW", "-d", url];
  if (packageName) {
    args.push(packageName);
  }
  await runAdb(adbPath, args, 5000);
}

export async function openSettingsViaAdb(adbPath: string, tvIp: string, adbPort: number): Promise<void> {
  const serial = `${tvIp}:${adbPort}`;
  await runAdb(adbPath, ["connect", serial], 2200);
  await runAdb(adbPath, ["-s", serial, "shell", "am", "start", "-W", "-a", "android.settings.SETTINGS"], 4000);
}

export async function sendKeyEventViaAdb(
  adbPath: string,
  tvIp: string,
  adbPort: number,
  keyCode: number
): Promise<void> {
  const serial = `${tvIp}:${adbPort}`;
  await runAdb(adbPath, ["connect", serial], 2200);
  await runAdb(adbPath, ["-s", serial, "shell", "input", "keyevent", String(keyCode)], 3000);
}

export async function setVolumePercentViaAdb(
  adbPath: string,
  tvIp: string,
  adbPort: number,
  percent: number
): Promise<{ level: number; max: number; percent: number }> {
  const serial = `${tvIp}:${adbPort}`;
  await runAdb(adbPath, ["connect", serial], 2200);

  let getOut = "";
  let useLegacyCmd = false;
  try {
    const res = await runAdb(
      adbPath,
      ["-s", serial, "shell", "cmd", "media_session", "volume", "--stream", "3", "--get"],
      3000
    );
    getOut = res.stdout;
  } catch {
    useLegacyCmd = true;
    const res = await runAdb(adbPath, ["-s", serial, "shell", "media", "volume", "--stream", "3", "--get"], 3000);
    getOut = res.stdout;
  }

  const rangeMatch = getOut.match(/range\s+is\s+\[0\.\.(\d+)\]/i);
  if (!rangeMatch?.[1]) {
    throw new Error("Unable to parse TV media volume range over ADB.");
  }
  const max = Math.max(1, Number(rangeMatch[1]));
  const targetStep = Math.max(0, Math.min(max, Math.round((percent / 100) * max)));

  if (!useLegacyCmd) {
    try {
      await runAdb(
        adbPath,
        ["-s", serial, "shell", "cmd", "media_session", "volume", "--stream", "3", "--set", String(targetStep)],
        3000
      );
    } catch {
      await runAdb(
        adbPath,
        ["-s", serial, "shell", "media", "volume", "--stream", "3", "--set", String(targetStep)],
        3000
      );
    }
  } else {
    await runAdb(
      adbPath,
      ["-s", serial, "shell", "media", "volume", "--stream", "3", "--set", String(targetStep)],
      3000
    );
  }

  return {
    level: targetStep,
    max,
    percent: Math.round((targetStep / max) * 100),
  };
}

export async function toggleSystemCaptionsViaAdb(
  adbPath: string,
  tvIp: string,
  adbPort: number
): Promise<{ enabled: boolean }> {
  const serial = `${tvIp}:${adbPort}`;
  await runAdb(adbPath, ["connect", serial], 2200);
  const { stdout } = await runAdb(
    adbPath,
    ["-s", serial, "shell", "settings", "get", "secure", "accessibility_captioning_enabled"],
    2500
  );
  const nextEnabled = stdout.trim() !== "1";
  await runAdb(
    adbPath,
    ["-s", serial, "shell", "settings", "put", "secure", "accessibility_captioning_enabled", nextEnabled ? "1" : "0"],
    2500
  );
  return { enabled: nextEnabled };
}

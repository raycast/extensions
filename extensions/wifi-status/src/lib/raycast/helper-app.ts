import { environment } from "@raycast/api";
import { execFile } from "node:child_process";
import { access, chmod, copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { promisify } from "node:util";
// Makes Raycast compile the Swift package into assets/compiled_raycast_swift/swift.
import "swift:../../../swift";
import { normalizeNames } from "../swift";
import type { NamesResult } from "../types";

/**
 * macOS only shows Wi-Fi network names to apps that may use Location, and only shows the Location prompt
 * to an app bundle with a usage description. The Swift binary that Raycast runs directly gets neither.
 * So, as in the published Geolocation extension (raycast/extensions, extensions/geolocation/src/location-app.ts),
 * the binary is copied into "Wi-Fi Status.app" in the extension's support folder, signed ad hoc and
 * launched with `open`; it writes its JSON result to a file.
 *
 * The ad hoc signature ties the Location permission to the exact binary, so the bundle is only rebuilt when the
 * compiled binary or the Info.plist changes: the stamp is a hash of both.
 */
const APP_VERSION = 3; // bump only when the Info.plist template changes

const APP_NAME = "Wi-Fi Status.app";
const EXECUTABLE = "WiFiStatus";
const USAGE =
  "Wi-Fi Status shows the name of your Wi-Fi network and of nearby networks. Your location is not used otherwise.";
const INFO_PLIST = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleIdentifier</key>
  <string>com.julianpaul.raycast-wifi-status.helper</string>
  <key>CFBundleName</key>
  <string>Wi-Fi Status</string>
  <key>CFBundleDisplayName</key>
  <string>Wi-Fi Status</string>
  <key>CFBundleExecutable</key>
  <string>${EXECUTABLE}</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>${APP_VERSION}</string>
  <key>CFBundleVersion</key>
  <string>${APP_VERSION}</string>
  <key>LSUIElement</key>
  <true/>
  <key>NSLocationUsageDescription</key>
  <string>${USAGE}</string>
  <key>NSLocationWhenInUseUsageDescription</key>
  <string>${USAGE}</string>
</dict>
</plist>
`;

/** The Swift side waits up to 60 s for the first-time prompt; a scan adds up to 10 s. */
const RUN_TIMEOUT_MS = 80_000;

const execFileAsync = promisify(execFile);
const readOrEmpty = (path: string) => readFile(path, "utf8").catch(() => "");

export const SWIFT_BINARY = join(environment.assetsPath, "compiled_raycast_swift", "swift");
const appPath = join(environment.supportPath, APP_NAME);
const stampPath = join(environment.supportPath, "helper-app-version");

// Built and checked once per process: each name read used to hash the binary again.
let appReady: Promise<string> | null = null;
function ensureApp(): Promise<string> {
  appReady ??= buildApp().catch((error) => {
    appReady = null; // a failed build is retried next time
    throw error;
  });
  return appReady;
}

async function buildApp(): Promise<string> {
  const binaryHash = createHash("sha256")
    .update(await readFile(SWIFT_BINARY))
    .update(INFO_PLIST)
    .digest("hex")
    .slice(0, 16);
  const stamp = `${APP_NAME} ${binaryHash}`;
  const macOS = join(appPath, "Contents", "MacOS");
  const executable = join(macOS, EXECUTABLE);
  const exists = await access(executable).then(
    () => true,
    () => false,
  );
  if (exists && (await readOrEmpty(stampPath)) === stamp) return appPath;

  await rm(appPath, { recursive: true, force: true });
  await mkdir(macOS, { recursive: true });
  await copyFile(SWIFT_BINARY, executable);
  await chmod(executable, 0o755);
  await writeFile(join(appPath, "Contents", "Info.plist"), INFO_PLIST);
  await execFileAsync("/usr/bin/codesign", ["--force", "--sign", "-", appPath]);
  // Written last, so an interrupted build is redone on the next run.
  await writeFile(stampPath, stamp);
  return appPath;
}

/** Runs an `@raycast` Swift function inside the helper app and returns its stdout. */
async function runInHelperApp(fn: string, args: unknown[]): Promise<string> {
  const app = await ensureApp();
  const dir = await mkdtemp(join(tmpdir(), "raycast-wifi-status-"));
  try {
    const stdout = join(dir, "stdout");
    const stderr = join(dir, "stderr");
    // `open -W` errors when the app quits before it starts waiting; the app's output decides the result.
    const launchError = await execFileAsync(
      "/usr/bin/open",
      [
        "-W",
        "-n",
        "-g",
        "--stdout",
        stdout,
        "--stderr",
        stderr,
        "-a",
        app,
        "--args",
        fn,
        ...args.map((a) => JSON.stringify(a)),
      ],
      { timeout: RUN_TIMEOUT_MS },
    ).then(
      () => null,
      (error: unknown) => error,
    );
    const output = (await readOrEmpty(stdout)).trim();
    if (output) return output;
    const error = (await readOrEmpty(stderr)).trim().split("\n").at(-1) ?? "";
    throw new Error(error || (launchError instanceof Error ? launchError.message : "The helper app wrote nothing"));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * Network name, access point and optionally nearby names (`includeScan`) through the helper app. Only `ask`
 * (the user chose Show Network Name) may show the macOS Location prompt; every other read reports the current
 * status without prompting.
 */
export async function readNames(includeScan = false, ask = false): Promise<NamesResult | null> {
  return normalizeNames(JSON.parse(await runInHelperApp("wifiNames", [includeScan, ask])));
}

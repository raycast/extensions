import { environment } from "@raycast/api";
import { execFile } from "node:child_process";
import { chmod, copyFile, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { KLocation } from "./types/types";
import "swift:../swift/Location";
// macOS only presents a Location Services prompt to an app bundle with a usage description.
// This helper app wraps Raycast's compiled Swift bridge so the permission is attributed to this extension.
const APP_VERSION = 2;
const APP_NAME = "Menubar Weather Location.app";
const EXECUTABLE = "Location";
const USAGE = "Menubar Weather uses your approximate current location to show local weather.";
const RUN_TIMEOUT_MS = 75_000;

const INFO_PLIST = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleIdentifier</key>
  <string>com.koinzhang.menubar-weather.location</string>
  <key>CFBundleName</key>
  <string>Menubar Weather Location</string>
  <key>CFBundleDisplayName</key>
  <string>Menubar Weather Location</string>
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

const execFileAsync = promisify(execFile);
const appPath = join(environment.supportPath, APP_NAME);
const stampPath = join(environment.supportPath, "location-app-version");

async function ensureLocationApp() {
  const sourcePath = join(environment.assetsPath, "compiled_raycast_swift", "Location");
  const executablePath = join(appPath, "Contents", "MacOS", EXECUTABLE);
  const infoPlistPath = join(appPath, "Contents", "Info.plist");
  const codeResourcesPath = join(appPath, "Contents", "_CodeSignature", "CodeResources");
  const stamp = `v${APP_VERSION}`;
  const [existingStamp, ...partsExist] = await Promise.all([
    readFile(stampPath, "utf8").catch(() => ""),
    ...[sourcePath, executablePath, infoPlistPath, codeResourcesPath].map((path) =>
      stat(path).then(Boolean, () => false),
    ),
  ]);
  if (partsExist[0] && partsExist.slice(1).every(Boolean) && existingStamp === stamp) return appPath;

  await rm(appPath, { recursive: true, force: true });
  await mkdir(join(appPath, "Contents", "MacOS"), { recursive: true });
  await copyFile(sourcePath, executablePath);
  await chmod(executablePath, 0o755);
  await writeFile(infoPlistPath, INFO_PLIST);
  await execFileAsync("/usr/bin/codesign", ["--force", "--sign", "-", appPath]);
  // Write last so an interrupted bundle creation or missing compiled binary is retried next time.
  await writeFile(stampPath, stamp);
  return appPath;
}

async function runInLocationApp(functionName: string, args: unknown[] = []): Promise<string> {
  const app = await ensureLocationApp();
  const tempDir = await mkdtemp(join(tmpdir(), "menubar-weather-location-"));
  const stdoutPath = join(tempDir, "stdout");
  const stderrPath = join(tempDir, "stderr");

  try {
    let launchError: unknown;
    try {
      await execFileAsync(
        "/usr/bin/open",
        [
          "-W",
          "-n",
          "-g",
          "--stdout",
          stdoutPath,
          "--stderr",
          stderrPath,
          "-a",
          app,
          "--args",
          functionName,
          ...args.map((argument) => JSON.stringify(argument)),
        ],
        { timeout: RUN_TIMEOUT_MS },
      );
    } catch (error) {
      // `open -W` can report an early exit even when Core Location returned a cached location.
      launchError = error;
    }

    const output = (await readFile(stdoutPath, "utf8").catch(() => "")).trim();
    const errorOutput = (await readFile(stderrPath, "utf8").catch(() => "")).trim();
    // The Swift bridge can write logs before its JSON result, while Core Location logs to stderr.
    const outputLines = output.split("\n");
    const resultLine = outputLines.find((line) => line.trimStart().startsWith("{"));
    if (resultLine) return resultLine;

    const detail =
      outputLines.filter(Boolean).at(-1) ||
      errorOutput ||
      (launchError instanceof Error ? launchError.message : "No output");
    if (/denied/i.test(detail)) {
      throw new Error(
        "Location access was denied. Allow Menubar Weather Location in System Settings → Privacy & Security → Location Services.",
      );
    }
    throw new Error(detail || "Could not get the current location.");
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}

function parseLocation(output: string): KLocation {
  const location = JSON.parse(output) as KLocation;
  if (!Number.isFinite(location.latitude) || !Number.isFinite(location.longitude)) {
    throw new Error("The location helper returned invalid coordinates.");
  }
  return location;
}

export async function getCurrentLocation(): Promise<KLocation> {
  return parseLocation(await runInLocationApp("getCurrentLocation"));
}

export async function getLocationFromAddress(address: string): Promise<KLocation> {
  return parseLocation(await runInLocationApp("getLocationFromAddress", [address]));
}

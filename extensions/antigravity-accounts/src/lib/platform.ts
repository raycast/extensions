import { environment } from "@raycast/api";
import { execFile, execFileSync } from "child_process";
import { createHash } from "crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
} from "fs";
import { homedir } from "os";
import { dirname, join } from "path";

/**
 * Platform layer: agy-auth ships one binary per OS/arch, so the extension
 * downloads and verifies the right one instead of bundling a single Windows exe.
 */

export const AGY_AUTH_VERSION = "0.5.3";
const RELEASE_BASE =
  "https://github.com/fikrilal/agy-auth/releases/download/v" + AGY_AUTH_VERSION;

/** Pinned hashes from the v0.5.3 checksums.txt: a tampered release cannot pass. */
const PINNED_SHA256: Record<string, string> = {
  "agy-auth-linux-x64":
    "a750750e9fdb46a50546188d4f77488046bb4718efc3994cdd4520dfe63822d6",
  "agy-auth-linux-arm64":
    "8c40340314571a305e12d531d656726da40a501e3f02eb1ccff446cffb1e2669",
  "agy-auth-darwin-x64":
    "5d168c1e1dbeec05c1e89bfb492acd87969cb90a3b326b1f295786f15c26e1c6",
  "agy-auth-darwin-arm64":
    "52de3090bc92c6898dc1217f428a1349afed54d8ab3c40ef5e4766c72929d7eb",
  "agy-auth-win32-x64.exe":
    "66493c96972e088b1cc0b31f8fadc8baadbde5734de02c31775171c478b3b280",
  "agy-auth-win32-arm64.exe":
    "d37d43978f845eda8fe1e214474a38bb5e940766ff46649b274ac1ed72b92879",
};

export const isWindows = process.platform === "win32";
export const isMac = process.platform === "darwin";

export function agyAssetName(): string | undefined {
  const arch =
    process.arch === "arm64"
      ? "arm64"
      : process.arch === "x64"
        ? "x64"
        : undefined;
  if (!arch) return undefined;
  if (process.platform === "win32") return "agy-auth-win32-" + arch + ".exe";
  if (process.platform === "darwin") return "agy-auth-darwin-" + arch;
  if (process.platform === "linux") return "agy-auth-linux-" + arch;
  return undefined;
}

export function agyCachePath(): string | undefined {
  const asset = agyAssetName();
  // The version is part of the path so a bump never keeps running an old build.
  return asset
    ? join(environment.supportPath, "agy-auth", AGY_AUTH_VERSION, asset)
    : undefined;
}

function sha256(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function runCurl(
  args: string[],
  timeout: number,
): Promise<{ code: number; stdout: string }> {
  return new Promise((resolve) => {
    execFile(
      "curl",
      args,
      {
        windowsHide: true,
        timeout,
        maxBuffer: 8 * 1024 * 1024,
        encoding: "utf8",
      },
      (error, stdout) =>
        resolve({ code: error ? 1 : 0, stdout: String(stdout ?? "") }),
    );
  });
}

let binaryPromise: Promise<string> | undefined;

/** Shares one download across concurrent callers (list + quota on first open). */
export function ensureAgyAuthBinary(proxy?: string): Promise<string> {
  binaryPromise ??= downloadAgyAuthBinary(proxy).catch((error) => {
    binaryPromise = undefined;
    throw error;
  });
  return binaryPromise;
}

async function downloadAgyAuthBinary(proxy?: string): Promise<string> {
  const asset = agyAssetName();
  const target = agyCachePath();
  if (!asset || !target) throw new Error("Unsupported platform for agy-auth.");
  if (existsSync(target) && statSync(target).size > 1_000_000) return target;

  mkdirSync(dirname(target), { recursive: true });
  const proxyArgs = proxy ? ["--proxy", proxy] : [];

  const expected = PINNED_SHA256[asset];
  if (!expected) throw new Error("No pinned checksum for " + asset + ".");

  const temp = target + "." + Date.now() + ".download";
  const download = await runCurl(
    [
      "-sL",
      "--fail",
      ...proxyArgs,
      "--max-time",
      "300",
      "-o",
      temp,
      RELEASE_BASE + "/" + asset,
    ],
    320_000,
  );
  if (download.code !== 0 || !existsSync(temp)) {
    rmSync(temp, { force: true });
    throw new Error(
      "Could not download " + asset + ". Check the Proxy preference.",
    );
  }
  if (sha256(temp) !== expected) {
    rmSync(temp, { force: true });
    throw new Error("The downloaded agy-auth binary failed its checksum.");
  }
  renameSync(temp, target);
  if (!isWindows) chmodSync(target, 0o755);
  return target;
}

/** Candidate locations of the Antigravity CLI, which agy-auth needs for OAuth client discovery. */
export function agyBinaryCandidates(): string[] {
  const home = homedir();
  if (isWindows) {
    return [
      join(
        home,
        "scoop",
        "apps",
        "antigravity-cli",
        "current",
        "antigravity-cli.exe",
      ),
      join(home, "scoop", "shims", "agy.exe"),
      join(
        process.env.LOCALAPPDATA ?? join(home, "AppData", "Local"),
        "Programs",
        "Antigravity",
        "agy.exe",
      ),
    ];
  }
  return [
    "/Applications/Antigravity.app/Contents/MacOS/antigravity-cli",
    "/Applications/Antigravity.app/Contents/Resources/antigravity-cli",
    join(home, "Applications/Antigravity.app/Contents/MacOS/antigravity-cli"),
    join(home, ".local/bin/agy"),
    "/usr/local/bin/agy",
    "/opt/homebrew/bin/agy",
  ];
}

export function findAgyBinary(): string | undefined {
  const found = agyBinaryCandidates().find((candidate) =>
    existsSync(candidate),
  );
  if (found) return found;
  if (!isWindows) {
    try {
      const which = execFileSync("which", ["agy"], {
        encoding: "utf8",
        timeout: 3000,
      }).trim();
      if (which) return which;
    } catch {
      // not on PATH
    }
  }
  return undefined;
}

/** macOS keeps proxy settings in scutil; Windows uses the registry. */
export async function detectSystemProxy(): Promise<string | undefined> {
  if (isMac) {
    const output = await new Promise<string>((resolve) => {
      execFile("scutil", ["--proxy"], { timeout: 5000 }, (_error, stdout) =>
        resolve(String(stdout ?? "")),
      );
    });
    // Only use a protocol when its enable flag is set: macOS keeps stale hosts.
    const httpsEnabled = /HTTPSEnable\s*:\s*1/.test(output);
    const httpEnabled = /HTTPEnable\s*:\s*1/.test(output);
    const httpsHost = httpsEnabled
      ? output.match(/HTTPSProxy\s*:\s*(\S+)/)?.[1]
      : undefined;
    const httpsPort = httpsEnabled
      ? output.match(/HTTPSPort\s*:\s*(\d+)/)?.[1]
      : undefined;
    const httpHost = httpEnabled
      ? output.match(/HTTPProxy\s*:\s*(\S+)/)?.[1]
      : undefined;
    const httpPort = httpEnabled
      ? output.match(/HTTPPort\s*:\s*(\d+)/)?.[1]
      : undefined;
    if (httpsHost) return "http://" + httpsHost + ":" + (httpsPort ?? "80");
    if (httpHost) return "http://" + httpHost + ":" + (httpPort ?? "80");
    return undefined;
  }
  if (isWindows) {
    const reg = join(
      process.env.SystemRoot ?? "C:\\Windows",
      "System32",
      "reg.exe",
    );
    return new Promise((resolve) => {
      execFile(
        reg,
        [
          "query",
          "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings",
        ],
        { windowsHide: true, timeout: 5000, encoding: "utf8" },
        (error, stdout) => {
          if (error) return resolve(undefined);
          const text = String(stdout ?? "");
          if (!/ProxyEnable\s+REG_DWORD\s+0x1/i.test(text))
            return resolve(undefined);
          const raw = text.match(/ProxyServer\s+REG_SZ\s+(.+)/i)?.[1]?.trim();
          if (!raw) return resolve(undefined);
          // ProxyServer may be "host:port" or a per-protocol list like
          // "http=host:80;https=host:443"; pick the HTTPS entry when present.
          if (!raw.includes("=")) return resolve(raw);
          const entries = new Map<string, string>();
          for (const part of raw.split(";")) {
            const [scheme, value] = part.split("=");
            if (scheme && value)
              entries.set(scheme.trim().toLowerCase(), value.trim());
          }
          resolve(entries.get("https") ?? entries.get("http") ?? undefined);
        },
      );
    });
  }
  return process.env.HTTPS_PROXY ?? process.env.HTTP_PROXY ?? undefined;
}

import { Toast, environment, showToast } from "@raycast/api";
import { createDeeplink } from "@raycast/utils";
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import {
  BASE_DIR,
  INSTALLED_APP_PATH,
  INSTALLED_BINARY_PATH,
  INSTALLED_CONTENTS_PATH,
  INSTALLED_HASH_PATH,
  INSTALLED_MACOS_PATH,
  SOCKET_PATH,
} from "./constants";
import {
  ExtensionPreferences,
  IPCCommand,
  IPCResult,
  SessionConfig,
} from "./types";

export function parseVocabulary(raw: string | undefined): string[] {
  if (!raw) return [];
  return Array.from(
    new Set(
      raw
        .split(/[,\n]+/)
        .map((entry) => entry.trim())
        .filter((entry) => entry.length > 0),
    ),
  ).slice(0, 1000);
}

export function buildSessionConfig(prefs: ExtensionPreferences): SessionConfig {
  return {
    apiKey: (prefs.geminiApiKey ?? "").trim(),
    finishBehavior: prefs.finishBehavior ?? "auto_paste",
    cleanupStyle: prefs.cleanupStyle ?? "smart",
    languageCode: prefs.languageCode ?? "auto",
    customVocabulary: parseVocabulary(prefs.customVocabulary),
    keepInClipboard: prefs.keepInClipboard ?? true,
    appendTrailingSpace: prefs.appendTrailingSpace ?? true,
    pasteDeeplink: createDeeplink({ command: "paste-last-clean" }),
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function sendIPCCommand(
  command: IPCCommand,
  timeoutMs = 4000,
): Promise<IPCResult> {
  return new Promise((resolve, reject) => {
    const client = net.createConnection(SOCKET_PATH);
    let buffer = "";
    let settled = false;

    const finish = (err?: Error, result?: IPCResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      client.destroy();
      if (err) {
        reject(err);
      } else if (result) {
        resolve(result);
      }
    };

    const timer = setTimeout(() => {
      finish(new Error(`Helper IPC timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    client.on("connect", () => {
      client.write(`${JSON.stringify(command)}\n`);
    });

    client.on("data", (chunk: Buffer) => {
      buffer += chunk.toString("utf8");
      const newlineIdx = buffer.indexOf("\n");
      if (newlineIdx !== -1) {
        const line = buffer.slice(0, newlineIdx).trim();
        try {
          const parsed = JSON.parse(line) as IPCResult;
          finish(undefined, parsed);
        } catch (err) {
          finish(err instanceof Error ? err : new Error(String(err)));
        }
      }
    });

    client.on("error", (err) => {
      finish(err);
    });

    client.on("end", () => {
      if (!settled) {
        const trimmed = buffer.trim();
        if (trimmed) {
          try {
            finish(undefined, JSON.parse(trimmed) as IPCResult);
            return;
          } catch {
            // fall through
          }
        }
        finish(
          new Error("Helper closed IPC connection without a valid response"),
        );
      }
    });
  });
}

async function tryPingHelper(): Promise<IPCResult | null> {
  try {
    if (!fs.existsSync(SOCKET_PATH)) {
      return null;
    }
    const res = await sendIPCCommand({ cmd: "ping" }, 450);
    return res.ok ? res : null;
  } catch {
    return null;
  }
}

function computeBundledNativeHash(): {
  hash: string;
  swiftFiles: string[];
  infoPlistSource: string;
} {
  const assetsNativeDir = path.join(environment.assetsPath, "native");
  const sourcesDir = path.join(assetsNativeDir, "Sources");
  const infoPlistSource = path.join(assetsNativeDir, "Info.plist");

  if (!fs.existsSync(sourcesDir) || !fs.existsSync(infoPlistSource)) {
    throw new Error(
      "Native overlay Swift sources were not found in extension assets.",
    );
  }

  const swiftFiles = fs
    .readdirSync(sourcesDir)
    .filter((f) => f.endsWith(".swift"))
    .sort()
    .map((f) => path.join(sourcesDir, f));

  if (swiftFiles.length === 0) {
    throw new Error("No Swift source files found in extension assets.");
  }

  const hasher = crypto.createHash("sha256");
  hasher.update(fs.readFileSync(infoPlistSource));
  for (const file of swiftFiles) {
    hasher.update(path.basename(file));
    hasher.update(fs.readFileSync(file));
  }

  return {
    hash: hasher.digest("hex"),
    swiftFiles,
    infoPlistSource,
  };
}

export async function ensureNativeHelperBuilt(
  forceRebuild = false,
): Promise<void> {
  const {
    hash: bundledHash,
    swiftFiles,
    infoPlistSource,
  } = computeBundledNativeHash();
  const installedHash = fs.existsSync(INSTALLED_HASH_PATH)
    ? fs.readFileSync(INSTALLED_HASH_PATH, "utf8").trim()
    : "";

  if (
    !forceRebuild &&
    fs.existsSync(INSTALLED_BINARY_PATH) &&
    bundledHash === installedHash
  ) {
    return;
  }

  if (!fs.existsSync("/usr/bin/swiftc")) {
    throw new Error(
      "Apple Command Line Tools are required to compile the native glass overlay. Run `xcode-select --install` in Terminal.",
    );
  }

  const toast = await showToast({
    style: Toast.Style.Animated,
    title: "Preparing Glass Overlay (one-time setup)…",
  });

  try {
    fs.mkdirSync(INSTALLED_MACOS_PATH, { recursive: true });

    execFileSync(
      "/usr/bin/swiftc",
      [
        "-O",
        "-swift-version",
        "5",
        "-framework",
        "AppKit",
        "-framework",
        "SwiftUI",
        "-framework",
        "AVFoundation",
        "-framework",
        "Carbon",
        "-framework",
        "ApplicationServices",
        ...swiftFiles,
        "-o",
        INSTALLED_BINARY_PATH,
      ],
      { stdio: "pipe" },
    );

    fs.copyFileSync(
      infoPlistSource,
      path.join(INSTALLED_CONTENTS_PATH, "Info.plist"),
    );
    fs.chmodSync(INSTALLED_BINARY_PATH, 0o755);

    try {
      execFileSync(
        "/usr/bin/codesign",
        ["--force", "--deep", "--sign", "-", INSTALLED_APP_PATH],
        {
          stdio: "pipe",
        },
      );
    } catch {
      // Non-fatal if ad-hoc codesign warns
    }

    fs.mkdirSync(BASE_DIR, { recursive: true });
    fs.writeFileSync(INSTALLED_HASH_PATH, `${bundledHash}\n`, "utf8");
    await toast.hide();
  } catch (err) {
    await toast.hide();
    throw err;
  }
}

function launchHelperApp(): void {
  execFileSync(
    "/usr/bin/open",
    [
      "-g",
      "-a",
      INSTALLED_APP_PATH,
      "--args",
      "--support-dir",
      BASE_DIR,
      "--socket-path",
      SOCKET_PATH,
    ],
    { stdio: "pipe" },
  );
}

export async function ensureHelperRunning(): Promise<IPCResult> {
  const { hash: bundledHash } = computeBundledNativeHash();
  const installedHash = fs.existsSync(INSTALLED_HASH_PATH)
    ? fs.readFileSync(INSTALLED_HASH_PATH, "utf8").trim()
    : "";

  const needsUpdate =
    bundledHash !== installedHash || !fs.existsSync(INSTALLED_BINARY_PATH);

  if (!needsUpdate) {
    const alive = await tryPingHelper();
    if (alive) {
      return alive;
    }
  } else {
    try {
      await sendIPCCommand({ cmd: "quit" }, 600);
      await sleep(180);
    } catch {
      // Ignore if not running
    }
  }

  await ensureNativeHelperBuilt(needsUpdate);
  launchHelperApp();

  for (let attempt = 0; attempt < 35; attempt++) {
    await sleep(80);
    const pong = await tryPingHelper();
    if (pong) {
      return pong;
    }
  }

  throw new Error(
    "Glass Overlay Helper launched but did not respond on Unix socket.",
  );
}

export async function restartHelper(): Promise<IPCResult> {
  try {
    await sendIPCCommand({ cmd: "quit" }, 700);
    await sleep(220);
  } catch {
    try {
      execFileSync(
        "/usr/bin/pkill",
        ["-f", "GCPVoiceOverlay.app/Contents/MacOS/GCPVoiceOverlay"],
        {
          stdio: "pipe",
        },
      );
      await sleep(150);
    } catch {
      // No stray process
    }
    fs.rmSync(SOCKET_PATH, { force: true });
  }

  await ensureNativeHelperBuilt(true);
  launchHelperApp();

  for (let attempt = 0; attempt < 35; attempt++) {
    await sleep(80);
    const pong = await tryPingHelper();
    if (pong) {
      return pong;
    }
  }

  throw new Error("Failed to restart Glass Overlay Helper.");
}

import { createDeeplink } from "@raycast/utils";
import fs from "node:fs";
import net from "node:net";
import { startOverlayWorker } from "swift:../../swift/overlay-helper";
import { BASE_DIR, SOCKET_PATH, WORKER_LOCK_PATH } from "./constants";
import { CleanupStyle, FinishBehavior, IPCCommand, IPCResult, SessionConfig } from "./types";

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

export function buildSessionConfig(prefs: Preferences): SessionConfig {
  const finishBehavior: FinishBehavior = prefs.finishBehavior === "review_first" ? "review_first" : "auto_paste";
  const cleanupStyle: CleanupStyle =
    prefs.cleanupStyle === "agent_prompt" || prefs.cleanupStyle === "verbatim" ? prefs.cleanupStyle : "smart";

  return {
    apiKey: (prefs.geminiApiKey ?? "").trim(),
    finishBehavior,
    cleanupStyle,
    languageCode: prefs.languageCode || "auto",
    customVocabulary: parseVocabulary(prefs.customVocabulary),
    keepInClipboard: prefs.keepInClipboard ?? true,
    appendTrailingSpace: prefs.appendTrailingSpace ?? true,
    pasteDeeplink: createDeeplink({ command: "paste-last-clean" }),
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function readLockedWorkerPid(): number | null {
  try {
    if (!fs.existsSync(WORKER_LOCK_PATH)) {
      return null;
    }
    const raw = fs.readFileSync(WORKER_LOCK_PATH, "utf8").trim();
    const pid = Number.parseInt(raw, 10);
    return Number.isInteger(pid) && pid > 1 ? pid : null;
  } catch {
    return null;
  }
}

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}

async function terminateExistingWorkerAndWaitForLockRelease(knownPid?: number): Promise<void> {
  const pid = knownPid ?? readLockedWorkerPid();

  try {
    await sendIPCCommand({ cmd: "quit" }, 650);
  } catch {
    // Worker may be unresponsive on socket; fall back to signal termination below
  }

  const targetPid = pid ?? readLockedWorkerPid();
  if (targetPid && isProcessAlive(targetPid)) {
    for (let i = 0; i < 12; i++) {
      await sleep(60);
      if (!isProcessAlive(targetPid)) break;
    }

    if (isProcessAlive(targetPid)) {
      try {
        process.kill(targetPid, "SIGTERM");
      } catch {
        // Process already exited
      }
      for (let i = 0; i < 15; i++) {
        await sleep(60);
        if (!isProcessAlive(targetPid)) break;
      }
    }

    if (isProcessAlive(targetPid)) {
      try {
        process.kill(targetPid, "SIGKILL");
      } catch {
        // Process already exited
      }
      for (let i = 0; i < 15; i++) {
        await sleep(60);
        if (!isProcessAlive(targetPid)) break;
      }
    }
  }

  fs.rmSync(SOCKET_PATH, { force: true });
}

export function sendIPCCommand(command: IPCCommand, timeoutMs = 4000): Promise<IPCResult> {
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
        finish(new Error("Helper closed IPC connection without a valid response"));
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

export async function ensureHelperRunning(): Promise<IPCResult> {
  const alive = await tryPingHelper();
  if (alive) {
    return alive;
  }

  // If a previous worker holds worker.lock while its socket is dead/unresponsive, stop it first
  const lockedPid = readLockedWorkerPid();
  if (lockedPid && isProcessAlive(lockedPid)) {
    await terminateExistingWorkerAndWaitForLockRelease(lockedPid);
  }

  fs.mkdirSync(BASE_DIR, { recursive: true });
  await startOverlayWorker(BASE_DIR, SOCKET_PATH);

  for (let attempt = 0; attempt < 40; attempt++) {
    await sleep(75);
    const pong = await tryPingHelper();
    if (pong) {
      return pong;
    }
  }

  throw new Error("Glass Overlay Helper launched but did not respond on Unix socket.");
}

export async function restartHelper(): Promise<IPCResult> {
  const currentPong = await tryPingHelper();
  await terminateExistingWorkerAndWaitForLockRelease(currentPong?.pid);

  fs.mkdirSync(BASE_DIR, { recursive: true });
  await startOverlayWorker(BASE_DIR, SOCKET_PATH);

  for (let attempt = 0; attempt < 40; attempt++) {
    await sleep(75);
    const pong = await tryPingHelper();
    if (pong) {
      return pong;
    }
  }

  throw new Error("Failed to restart Glass Overlay Helper.");
}

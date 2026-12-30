import { createDeeplink } from "@raycast/utils";
import fs from "node:fs";
import net from "node:net";
import {
  resetOverlayPosition as resetSavedOverlayPositionInDefaults,
  startOverlayWorker,
  stopOverlayWorker,
} from "swift:../../swift/overlay-helper";
import { BASE_DIR, SOCKET_PATH } from "./constants";
import { CleanupStyle, FinishBehavior, IPCCommand, IPCResult, SessionConfig } from "./types";

const ISO_TO_BCP47: Record<string, string> = {
  auto: "auto",
  en: "en-US",
  es: "es-US",
  fr: "fr-FR",
  de: "de-DE",
  it: "it-IT",
  pt: "pt-BR",
  zh: "cmn-Hans-CN",
  ja: "ja-JP",
  ko: "ko-KR",
  ru: "ru-RU",
  bn: "bn-BD",
};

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
  const rawLang = prefs.language || "auto";
  const languageCode = ISO_TO_BCP47[rawLang] ?? rawLang;

  return {
    apiKey: (prefs.geminiApiKey ?? "").trim(),
    finishBehavior,
    cleanupStyle,
    languageCode,
    customVocabulary: parseVocabulary(prefs.customVocabulary),
    keepInClipboard: prefs.keepInClipboard ?? true,
    appendTrailingSpace: prefs.appendTrailingSpace ?? true,
    pasteDeeplink: createDeeplink({ command: "paste-last-clean" }),
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function stopExistingWorkerSafely(): Promise<void> {
  try {
    await sendIPCCommand({ cmd: "quit" }, 600);
  } catch {
    // Worker may be unresponsive on socket; stopOverlayWorker verifies flock + proc_pidpath before signaling
  }

  await stopOverlayWorker(BASE_DIR);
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

  await stopOverlayWorker(BASE_DIR);
  fs.rmSync(SOCKET_PATH, { force: true });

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

export async function restartHelper(): Promise<void> {
  await stopExistingWorkerSafely();
}

export async function resetOverlayPosition(): Promise<void> {
  await resetSavedOverlayPositionInDefaults();
  if (fs.existsSync(SOCKET_PATH)) {
    try {
      await sendIPCCommand({ cmd: "reset_position" }, 600);
    } catch {
      // No active session listening; UserDefaults was already cleared for the next session
    }
  }
}

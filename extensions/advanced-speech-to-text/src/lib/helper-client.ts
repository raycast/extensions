import { createDeeplink } from "@raycast/utils";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import {
  resetOverlayPosition as resetSavedOverlayPositionInDefaults,
  startOverlayWorker,
  stopOverlayWorker,
} from "swift:../../swift/overlay-helper";
import { BASE_DIR, IPC_SECRET_PATH, SOCKET_DIR, SOCKET_PATH, ensurePrivateDirectory } from "./constants";
import {
  CleanupStyle,
  FinishBehavior,
  IPCAuthenticatedRequest,
  IPCAuthenticatedResponse,
  IPCClientHello,
  IPCCommand,
  IPCResult,
  IPCServerHello,
  SessionConfig,
} from "./types";

// Worst-case Gemini finalization fallback chain is 27.7s (3.2s live drain + 10s transcribe-1 + 10s flash-lite + 4.5s agent polish)
export const STOP_DICTATION_IPC_TIMEOUT_MS = 35_000;

const DOMAIN_SERVER_HELLO = "ASTT-SERVER-HELLO-V1";
const DOMAIN_CLIENT_CMD = "ASTT-CLIENT-CMD-V1";
const DOMAIN_SERVER_RESULT = "ASTT-SERVER-RESULT-V1";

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

function generateAndWriteIPCSecret(): string {
  ensurePrivateDirectory(BASE_DIR);
  const secret = crypto.randomBytes(32).toString("hex");
  const tmpSecretPath = path.join(BASE_DIR, `ipc.secret.tmp.${process.pid}.${Date.now()}`);
  fs.rmSync(tmpSecretPath, { force: true });
  fs.writeFileSync(tmpSecretPath, secret, { encoding: "utf8", mode: 0o600, flag: "wx" });
  fs.chmodSync(tmpSecretPath, 0o600);
  fs.renameSync(tmpSecretPath, IPC_SECRET_PATH);
  return secret;
}

function readValidatedIPCSecret(): string | null {
  try {
    const stat = fs.lstatSync(IPC_SECRET_PATH);
    if (stat.isSymbolicLink() || !stat.isFile()) {
      return null;
    }
    const currentUid = typeof process.geteuid === "function" ? process.geteuid() : undefined;
    if (currentUid !== undefined && stat.uid !== currentUid) {
      return null;
    }
    if ((stat.mode & 0o077) !== 0) {
      return null;
    }
    const secret = fs.readFileSync(IPC_SECRET_PATH, "utf8").trim();
    return /^[0-9a-f]{64}$/.test(secret) ? secret : null;
  } catch {
    return null;
  }
}

function validateSocketFileOwnership(): void {
  ensurePrivateDirectory(SOCKET_DIR);
  const stat = fs.lstatSync(SOCKET_PATH);
  if (stat.isSymbolicLink() || !stat.isSocket()) {
    throw new Error("Refusing to connect to non-socket or symlink IPC endpoint.");
  }
  const currentUid = typeof process.geteuid === "function" ? process.geteuid() : undefined;
  if (currentUid !== undefined && stat.uid !== currentUid) {
    throw new Error(`Refusing to connect to IPC socket owned by unexpected uid (${stat.uid}).`);
  }
}

function computeHmacHex(secret: string, message: string): string {
  return crypto.createHmac("sha256", secret).update(message, "utf8").digest("hex");
}

function verifyHexMacConstantTime(actualHex: unknown, expectedHex: string): boolean {
  if (typeof actualHex !== "string" || actualHex.length !== 64 || !/^[0-9a-f]{64}$/.test(actualHex)) {
    return false;
  }
  const actualBuf = Buffer.from(actualHex, "utf8");
  const expectedBuf = Buffer.from(expectedHex, "utf8");
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

async function stopExistingWorkerSafely(): Promise<void> {
  try {
    await sendIPCCommand({ cmd: "quit" }, 600);
  } catch {
    // Worker may be unresponsive or hold an expired secret; stopOverlayWorker verifies flock + proc_pidpath before signaling
  }

  await stopOverlayWorker(BASE_DIR);
  fs.rmSync(SOCKET_PATH, { force: true });
  fs.rmSync(IPC_SECRET_PATH, { force: true });
}

export function sendIPCCommand(command: IPCCommand, timeoutMs = 4000): Promise<IPCResult> {
  return new Promise((resolve, reject) => {
    const secret = readValidatedIPCSecret();
    if (!secret) {
      reject(new Error("Missing or invalid IPC authentication secret."));
      return;
    }

    try {
      validateSocketFileOwnership();
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)));
      return;
    }

    // Never transmit the shared secret over the socket:
    // 1) Client sends random clientNonce
    // 2) Server proves knowledge of secret via HMAC(secret, DOMAIN_SERVER_HELLO + clientNonce + serverNonce)
    // 3) Only after server proof passes does client send command (e.g. apiKey) signed with DOMAIN_CLIENT_CMD
    // 4) Server signs response payload with DOMAIN_SERVER_RESULT
    const clientNonce = crypto.randomBytes(16).toString("hex");
    let serverNonce = "";
    let phase: "awaiting_server_hello" | "awaiting_result" = "awaiting_server_hello";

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

    const handleLine = (line: string) => {
      if (!line) return;

      if (phase === "awaiting_server_hello") {
        let hello: IPCServerHello;
        try {
          hello = JSON.parse(line) as IPCServerHello;
        } catch {
          finish(new Error("Malformed IPC server challenge response."));
          return;
        }

        if (typeof hello.serverNonce !== "string" || !/^[0-9a-f]{32}$/.test(hello.serverNonce)) {
          finish(new Error("Invalid server nonce in IPC challenge-response."));
          return;
        }

        const expectedHelloProof = computeHmacHex(
          secret,
          [DOMAIN_SERVER_HELLO, clientNonce, hello.serverNonce].join("\n"),
        );
        if (!verifyHexMacConstantTime(hello.serverProof, expectedHelloProof)) {
          finish(new Error("Untrusted IPC listener (server challenge-response verification failed)."));
          return;
        }

        serverNonce = hello.serverNonce;
        phase = "awaiting_result";

        const commandJSON = JSON.stringify(command);
        const clientProof = computeHmacHex(
          secret,
          [DOMAIN_CLIENT_CMD, clientNonce, serverNonce, commandJSON].join("\n"),
        );
        const authReq: IPCAuthenticatedRequest = {
          payload: commandJSON,
          clientProof,
        };
        client.write(`${JSON.stringify(authReq)}\n`);
        return;
      }

      let authResp: IPCAuthenticatedResponse;
      try {
        authResp = JSON.parse(line) as IPCAuthenticatedResponse;
      } catch {
        finish(new Error("Malformed authenticated IPC response envelope."));
        return;
      }

      if (typeof authResp.payload !== "string") {
        finish(new Error("Missing IPC response payload."));
        return;
      }

      const expectedResultProof = computeHmacHex(
        secret,
        [DOMAIN_SERVER_RESULT, clientNonce, serverNonce, authResp.payload].join("\n"),
      );
      if (!verifyHexMacConstantTime(authResp.serverProof, expectedResultProof)) {
        finish(new Error("Untrusted IPC response from helper (HMAC verification failed)."));
        return;
      }

      try {
        const parsedResult = JSON.parse(authResp.payload) as IPCResult;
        finish(undefined, parsedResult);
      } catch (err) {
        finish(err instanceof Error ? err : new Error(String(err)));
      }
    };

    client.on("connect", () => {
      const clientHello: IPCClientHello = { clientNonce };
      client.write(`${JSON.stringify(clientHello)}\n`);
    });

    client.on("data", (chunk: Buffer) => {
      buffer += chunk.toString("utf8");
      while (!settled) {
        const newlineIdx = buffer.indexOf("\n");
        if (newlineIdx === -1) {
          break;
        }
        const line = buffer.slice(0, newlineIdx).trim();
        buffer = buffer.slice(newlineIdx + 1);
        handleLine(line);
      }
    });

    client.on("error", (err) => {
      finish(err);
    });

    client.on("end", () => {
      if (!settled) {
        const trimmed = buffer.trim();
        if (trimmed) {
          buffer = "";
          handleLine(trimmed);
        }
        if (!settled) {
          finish(new Error("Helper closed IPC connection without completing authenticated exchange"));
        }
      }
    });
  });
}

async function tryPingHelper(): Promise<IPCResult | null> {
  try {
    if (!fs.existsSync(SOCKET_PATH)) {
      return null;
    }
    const res = await sendIPCCommand({ cmd: "ping" }, 600);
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
  ensurePrivateDirectory(BASE_DIR);
  ensurePrivateDirectory(SOCKET_DIR);
  fs.rmSync(SOCKET_PATH, { force: true });
  generateAndWriteIPCSecret();

  await startOverlayWorker(BASE_DIR, SOCKET_PATH);

  for (let attempt = 0; attempt < 40; attempt++) {
    await sleep(75);
    const pong = await tryPingHelper();
    if (pong) {
      return pong;
    }
  }

  throw new Error("Glass Overlay Helper launched but did not respond with valid authentication on Unix socket.");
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
      // No active authenticated session listening; UserDefaults was already cleared for the next session
    }
  }
}

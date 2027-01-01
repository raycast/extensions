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
  IPCClientHello,
  IPCCommand,
  IPCEncryptedEnvelope,
  IPCResult,
  IPCServerHello,
  SessionConfig,
} from "./types";

// Worst-case Gemini finalization fallback chain is 27.7s (3.2s live drain + 10s transcribe-1 + 10s flash-lite + 4.5s agent polish)
export const STOP_DICTATION_IPC_TIMEOUT_MS = 35_000;
const MAX_IPC_BUFFER_BYTES = 512 * 1024;

const DOMAIN_SERVER_HELLO = "ASTT-SERVER-HELLO-V1";
const HKDF_INFO_C2S = "ASTT-IPC-C2S-AES256GCM-V1";
const HKDF_INFO_S2C = "ASTT-IPC-S2C-AES256GCM-V1";
const AAD_CLIENT_CMD = "ASTT-CLIENT-CMD-AEAD-V1";
const AAD_SERVER_RESULT = "ASTT-SERVER-RESULT-AEAD-V1";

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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isValidServerHello(value: unknown): value is IPCServerHello {
  return (
    isPlainObject(value) &&
    typeof value.serverNonce === "string" &&
    /^[0-9a-f]{32}$/.test(value.serverNonce) &&
    typeof value.serverProof === "string" &&
    /^[0-9a-f]{64}$/.test(value.serverProof)
  );
}

function isValidEncryptedEnvelope(value: unknown): value is IPCEncryptedEnvelope {
  return (
    isPlainObject(value) &&
    typeof value.iv === "string" &&
    /^[0-9a-f]{24}$/.test(value.iv) &&
    typeof value.ciphertext === "string" &&
    value.ciphertext.length >= 2 &&
    value.ciphertext.length % 2 === 0 &&
    /^[0-9a-f]+$/.test(value.ciphertext) &&
    typeof value.tag === "string" &&
    /^[0-9a-f]{32}$/.test(value.tag)
  );
}

function isValidIPCResult(value: unknown): value is IPCResult {
  return (
    isPlainObject(value) &&
    typeof value.ok === "boolean" &&
    typeof value.action === "string" &&
    typeof value.state === "string"
  );
}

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

function readValidatedIPCSecretBytes(): Buffer | null {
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
    const secretHex = fs.readFileSync(IPC_SECRET_PATH, "utf8").trim().toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(secretHex)) {
      return null;
    }
    return Buffer.from(secretHex, "hex");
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

function computeHmacHex(secretBytes: Buffer, message: string): string {
  return crypto.createHmac("sha256", secretBytes).update(message, "utf8").digest("hex");
}

function verifyHexMacConstantTime(actualHex: string, expectedHex: string): boolean {
  if (actualHex.length !== 64 || expectedHex.length !== 64) {
    return false;
  }
  const actualBuf = Buffer.from(actualHex, "hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (actualBuf.length !== 32 || expectedBuf.length !== 32) {
    return false;
  }
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function deriveDirectionalKey(
  secretBytes: Buffer,
  clientNonceHex: string,
  serverNonceHex: string,
  infoLabel: string,
): Buffer {
  const salt = Buffer.concat([Buffer.from(clientNonceHex, "hex"), Buffer.from(serverNonceHex, "hex")]);
  const derived = crypto.hkdfSync("sha256", secretBytes, salt, Buffer.from(infoLabel, "utf8"), 32);
  return Buffer.from(derived);
}

function encryptAEADEnvelope(key: Buffer, plaintextUtf8: string, aadUtf8: string): IPCEncryptedEnvelope {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv, { authTagLength: 16 });
  cipher.setAAD(Buffer.from(aadUtf8, "utf8"));
  const ciphertext = Buffer.concat([cipher.update(plaintextUtf8, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    iv: iv.toString("hex"),
    ciphertext: ciphertext.toString("hex"),
    tag: tag.toString("hex"),
  };
}

function decryptAEADEnvelope(key: Buffer, envelope: IPCEncryptedEnvelope, aadUtf8: string): string {
  const iv = Buffer.from(envelope.iv, "hex");
  const ciphertext = Buffer.from(envelope.ciphertext, "hex");
  const tag = Buffer.from(envelope.tag, "hex");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv, { authTagLength: 16 });
  decipher.setAAD(Buffer.from(aadUtf8, "utf8"));
  decipher.setAuthTag(tag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return plaintext.toString("utf8");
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
    const secretBytes = readValidatedIPCSecretBytes();
    if (!secretBytes) {
      reject(new Error("Missing or invalid IPC authentication secret."));
      return;
    }

    try {
      validateSocketFileOwnership();
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)));
      return;
    }

    // Zero-secret-transmission mutual challenge-response + AES-256-GCM AEAD encryption:
    // 1) Client sends random clientNonce
    // 2) Server proves knowledge of secret via HMAC-SHA256(secret, DOMAIN_SERVER_HELLO + clientNonce + serverNonce)
    // 3) Client derives directional AES-256-GCM keys via HKDF-SHA256(secret, salt = clientNonce || serverNonce)
    //    and encrypts the command payload (protecting config.apiKey in transit even against a local socket relay)
    // 4) Server decrypts/authenticates command and returns an AES-256-GCM encrypted response envelope
    const clientNonce = crypto.randomBytes(16).toString("hex");
    let serverNonce = "";
    let s2cKey: Buffer | null = null;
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
        let parsedHello: unknown;
        try {
          parsedHello = JSON.parse(line);
        } catch {
          finish(new Error("Malformed IPC server challenge JSON."));
          return;
        }

        if (!isValidServerHello(parsedHello)) {
          finish(new Error("Invalid IPC server challenge object."));
          return;
        }

        const expectedHelloProof = computeHmacHex(
          secretBytes,
          [DOMAIN_SERVER_HELLO, clientNonce, parsedHello.serverNonce].join("\n"),
        );
        if (!verifyHexMacConstantTime(parsedHello.serverProof, expectedHelloProof)) {
          finish(new Error("Untrusted IPC listener (server challenge-response verification failed)."));
          return;
        }

        serverNonce = parsedHello.serverNonce;
        const c2sKey = deriveDirectionalKey(secretBytes, clientNonce, serverNonce, HKDF_INFO_C2S);
        s2cKey = deriveDirectionalKey(secretBytes, clientNonce, serverNonce, HKDF_INFO_S2C);
        phase = "awaiting_result";

        const commandJSON = JSON.stringify(command);
        const aad = [AAD_CLIENT_CMD, clientNonce, serverNonce].join("\n");
        const encryptedReq = encryptAEADEnvelope(c2sKey, commandJSON, aad);
        client.write(`${JSON.stringify(encryptedReq)}\n`);
        return;
      }

      let parsedEnvelope: unknown;
      try {
        parsedEnvelope = JSON.parse(line);
      } catch {
        finish(new Error("Malformed encrypted IPC response JSON."));
        return;
      }

      if (!isValidEncryptedEnvelope(parsedEnvelope) || !s2cKey) {
        finish(new Error("Invalid encrypted IPC response envelope."));
        return;
      }

      let decryptedJSON: string;
      try {
        const aad = [AAD_SERVER_RESULT, clientNonce, serverNonce].join("\n");
        decryptedJSON = decryptAEADEnvelope(s2cKey, parsedEnvelope, aad);
      } catch {
        finish(new Error("Untrusted IPC response from helper (AEAD decryption failed)."));
        return;
      }

      let parsedResult: unknown;
      try {
        parsedResult = JSON.parse(decryptedJSON);
      } catch {
        finish(new Error("Malformed decrypted IPC result JSON."));
        return;
      }

      if (!isValidIPCResult(parsedResult)) {
        finish(new Error("Invalid IPC result object structure."));
        return;
      }

      finish(undefined, parsedResult);
    };

    client.on("connect", () => {
      const clientHello: IPCClientHello = { clientNonce };
      client.write(`${JSON.stringify(clientHello)}\n`);
    });

    client.on("data", (chunk: Buffer) => {
      buffer += chunk.toString("utf8");
      if (Buffer.byteLength(buffer, "utf8") > MAX_IPC_BUFFER_BYTES) {
        finish(new Error("IPC response exceeded maximum frame size."));
        return;
      }

      while (!settled) {
        const newlineIdx = buffer.indexOf("\n");
        if (newlineIdx === -1) {
          break;
        }
        const line = buffer.slice(0, newlineIdx).trim();
        buffer = buffer.slice(newlineIdx + 1);
        try {
          handleLine(line);
        } catch (err) {
          finish(err instanceof Error ? err : new Error(String(err)));
          return;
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
          buffer = "";
          try {
            handleLine(trimmed);
          } catch (err) {
            finish(err instanceof Error ? err : new Error(String(err)));
            return;
          }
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

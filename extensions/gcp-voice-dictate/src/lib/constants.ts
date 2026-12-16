import { environment } from "@raycast/api";
import os from "node:os";
import path from "node:path";

export const LEGACY_BASE_DIR = path.join(os.homedir(), ".gcp-voice-dictate");
export const BASE_DIR = environment.supportPath;

function resolveShortSocketPath(): string {
  const candidate = path.join(os.tmpdir(), "gcp-voice-dictate.sock");
  if (Buffer.byteLength(candidate, "utf8") < 96) {
    return candidate;
  }
  const uid = typeof process.getuid === "function" ? process.getuid() : "user";
  return `/tmp/gcp-dictate-${uid}.sock`;
}

export const SOCKET_PATH = resolveShortSocketPath();
export const HISTORY_PATH = path.join(BASE_DIR, "history.json");
export const HISTORY_LOCK_PATH = path.join(BASE_DIR, "history.json.lock");
export const PENDING_PASTE_PATH = path.join(BASE_DIR, "pending-paste.json");

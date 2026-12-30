import { environment } from "@raycast/api";
import os from "node:os";
import path from "node:path";

export const BASE_DIR = environment.supportPath;

function resolveShortSocketPath(): string {
  const candidate = path.join(os.tmpdir(), "astt-voice-dictate.sock");
  if (Buffer.byteLength(candidate, "utf8") < 96) {
    return candidate;
  }
  const uid = typeof process.getuid === "function" ? process.getuid() : "user";
  return `/tmp/astt-dictate-${uid}.sock`;
}

export const SOCKET_PATH = resolveShortSocketPath();

import { environment } from "@raycast/api";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const BASE_DIR = environment.supportPath;
export const IPC_SECRET_PATH = path.join(BASE_DIR, "ipc.secret");

const MAX_UNIX_SOCKET_BYTES = 100; // macOS sockaddr_un.sun_path limit is 104 bytes including NUL

export function ensurePrivateDirectory(dirPath: string): void {
  fs.mkdirSync(dirPath, { recursive: true, mode: 0o700 });
  const stat = fs.lstatSync(dirPath);
  if (stat.isSymbolicLink() || !stat.isDirectory()) {
    throw new Error(`Refusing to use non-directory or symlink IPC path: ${dirPath}`);
  }
  const currentUid = typeof process.geteuid === "function" ? process.geteuid() : undefined;
  if (currentUid !== undefined && stat.uid !== currentUid) {
    throw new Error(`Refusing to use IPC directory owned by unexpected uid (${stat.uid}): ${dirPath}`);
  }
  if ((stat.mode & 0o077) !== 0) {
    fs.chmodSync(dirPath, 0o700);
    const verifyStat = fs.lstatSync(dirPath);
    if ((verifyStat.mode & 0o077) !== 0) {
      throw new Error(`Failed to enforce 0700 permissions on IPC directory: ${dirPath}`);
    }
  }
}

function resolvePrivateSocketPath(): { socketDir: string; socketPath: string } {
  const home = os.homedir();
  const candidates = [
    BASE_DIR,
    path.join(home, "Library", "Caches", "com.raycast.astt"),
    path.join(home, ".raycast-astt"),
  ];

  // Allow macOS per-user Darwin temp dir (/private/var/folders/...) only if needed for extreme home path lengths; NEVER /tmp
  try {
    const realTmp = fs.realpathSync(os.tmpdir());
    if (realTmp.startsWith("/private/var/folders/") || realTmp.startsWith("/var/folders/")) {
      candidates.push(path.join(realTmp, "com.raycast.astt"));
    }
  } catch {
    // Ignore if os.tmpdir() cannot be resolved
  }

  for (const dir of candidates) {
    const sock = path.join(dir, "s.sock");
    if (Buffer.byteLength(sock, "utf8") <= MAX_UNIX_SOCKET_BYTES) {
      return { socketDir: dir, socketPath: sock };
    }
  }

  throw new Error("Could not resolve a user-private Unix domain socket path within macOS sun_path length limits.");
}

const resolved = resolvePrivateSocketPath();
export const SOCKET_DIR = resolved.socketDir;
export const SOCKET_PATH = resolved.socketPath;

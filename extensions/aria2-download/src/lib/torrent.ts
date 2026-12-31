import { promises as fs } from "node:fs";
import path from "node:path";

export function isTorrentPath(filePath: string | undefined): boolean {
  return (
    typeof filePath === "string" &&
    path.extname(filePath).toLowerCase() === ".torrent"
  );
}

const MAX_TORRENT_BYTES = 20 * 1024 * 1024;

export async function readTorrentBase64(filePath: string): Promise<string> {
  if (!isTorrentPath(filePath)) {
    throw new Error("Please choose a .torrent file.");
  }
  const stat = await fs.stat(filePath);
  if (stat.size > MAX_TORRENT_BYTES) {
    throw new Error("The selected .torrent file exceeds the 20 MiB limit.");
  }
  const buffer = await fs.readFile(filePath);
  if (buffer.length === 0 || buffer[0] !== 0x64) {
    throw new Error(
      "The selected file does not look like a bencoded .torrent file.",
    );
  }
  return buffer.toString("base64");
}

export function torrentDisplayName(filePath: string): string {
  return path.basename(filePath, path.extname(filePath));
}

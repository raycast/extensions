import { readdir, readFile, stat } from "fs/promises";
import { join } from "path";
import { getUserDataDir } from "./browser";
import { listProfiles } from "./profiles";

export interface TabSessionInfo {
  /** Profile directory the tab belongs to, e.g. "Default" or "Profile 1". */
  profile?: string;
  pinned: boolean;
  lastActive?: Date;
}

// Chrome's session files (SNSS) are append-only logs of commands: [uint16 size][uint8 id][payload].
const COMMAND_SET_PINNED_STATE = 12;
const COMMAND_LAST_ACTIVE_TIME = 21;

/** Chrome stores times as microseconds since 1601-01-01. */
function fromChromeTime(microseconds: bigint): Date {
  return new Date(Number(microseconds / 1000n) - 11644473600000);
}

function parseSession(data: Buffer, into: Map<number, TabSessionInfo>, profile: string) {
  if (data.length < 8 || data.toString("latin1", 0, 4) !== "SNSS") {
    return;
  }
  let pos = 8;
  while (pos + 2 <= data.length) {
    const size = data.readUInt16LE(pos);
    pos += 2;
    if (size === 0 || pos + size > data.length) {
      break;
    }
    const id = data[pos];
    const payloadStart = pos + 1;
    pos += size;

    if (id === COMMAND_SET_PINNED_STATE && size >= 6) {
      const tabId = data.readInt32LE(payloadStart);
      const info = into.get(tabId) ?? { pinned: false };
      info.pinned = data[payloadStart + 4] !== 0;
      info.profile = profile;
      into.set(tabId, info);
    } else if (id === COMMAND_LAST_ACTIVE_TIME && size >= 17) {
      const tabId = data.readInt32LE(payloadStart);
      const info = into.get(tabId) ?? { pinned: false };
      info.lastActive = fromChromeTime(data.readBigInt64LE(payloadStart + size - 1 - 8));
      info.profile = profile;
      into.set(tabId, info);
    }
  }
}

/**
 * Reads pinned state and last-active time for every open tab, keyed by the same id AppleScript reports.
 * Chrome keeps the data in the profile's live Session files, which are readable while the browser runs.
 */
export async function readTabSessionInfo(): Promise<Map<number, TabSessionInfo>> {
  const result = new Map<number, TabSessionInfo>();
  for (const profile of await listProfiles()) {
    const dir = join(getUserDataDir(), profile.dir, "Sessions");
    try {
      const names = (await readdir(dir)).filter((name) => name.startsWith("Session_"));
      const files = await Promise.all(
        names.map(async (name) => ({ path: join(dir, name), mtime: (await stat(join(dir, name))).mtimeMs })),
      );
      // The two newest files cover a browser run that has just restarted; later files win.
      const newest = files
        .sort((a, b) => b.mtime - a.mtime)
        .slice(0, 2)
        .reverse();
      for (const file of newest) {
        parseSession(await readFile(file.path), result, profile.dir);
      }
    } catch {
      // Profile without sessions: its tabs are treated as unknown and never closed.
    }
  }
  return result;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Formats an elapsed time in milliseconds as "3d 4h" or "5h". */
export function formatAge(ms: number): string {
  const days = Math.floor(ms / DAY_MS);
  const hours = Math.floor((ms % DAY_MS) / (60 * 60 * 1000));
  return days > 0 ? `${days}d ${hours}h` : `${hours}h`;
}

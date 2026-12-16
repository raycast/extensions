import fs from "node:fs";
import path from "node:path";
import { BASE_DIR, HISTORY_LOCK_PATH, HISTORY_PATH, LEGACY_BASE_DIR, PENDING_PASTE_PATH } from "./constants";
import { DictationHistoryItem, PendingPastePayload } from "./types";

const STALE_LOCK_MS = 10_000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isProcessAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    return code === "EPERM";
  }
}

function cleanStaleLockIfNeeded(): void {
  try {
    const raw = fs.readFileSync(HISTORY_LOCK_PATH, "utf8").trim();
    const [pidStr, tsStr] = raw.split(":");
    const pid = Number.parseInt(pidStr ?? "", 10);
    const createdMs = Number.parseInt(tsStr ?? "", 10);

    if (Number.isFinite(pid) && Number.isFinite(createdMs)) {
      if (!isProcessAlive(pid) || Date.now() - createdMs > STALE_LOCK_MS) {
        fs.rmSync(HISTORY_LOCK_PATH, { force: true });
      }
      return;
    }

    const stat = fs.statSync(HISTORY_LOCK_PATH);
    if (Date.now() - stat.mtimeMs > STALE_LOCK_MS) {
      fs.rmSync(HISTORY_LOCK_PATH, { force: true });
    }
  } catch {
    // Lock file was already removed
  }
}

async function withHistoryLock<T>(fn: () => T | Promise<T>): Promise<T> {
  fs.mkdirSync(BASE_DIR, { recursive: true });
  let acquired = false;

  for (let attempt = 0; attempt < 120; attempt++) {
    try {
      const fd = fs.openSync(HISTORY_LOCK_PATH, "wx", 0o600);
      fs.writeFileSync(fd, `${process.pid}:${Date.now()}`, "utf8");
      fs.closeSync(fd);
      acquired = true;
      break;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === "EEXIST") {
        cleanStaleLockIfNeeded();
        await sleep(15);
        continue;
      }
      throw err;
    }
  }

  if (!acquired) {
    throw new Error("Timed out waiting for dictation history lock.");
  }

  try {
    return await fn();
  } finally {
    fs.rmSync(HISTORY_LOCK_PATH, { force: true });
  }
}

function ensureDirAndMigrateUnsafe(): void {
  fs.mkdirSync(BASE_DIR, { recursive: true });
  if (!fs.existsSync(HISTORY_PATH)) {
    const legacyHistory = path.join(LEGACY_BASE_DIR, "history.json");
    if (fs.existsSync(legacyHistory)) {
      try {
        fs.copyFileSync(legacyHistory, HISTORY_PATH);
        fs.chmodSync(HISTORY_PATH, 0o600);
      } catch {
        // Ignore non-fatal legacy migration failure
      }
    }
  }
}

function readHistoryUnsafe(): DictationHistoryItem[] {
  ensureDirAndMigrateUnsafe();
  if (!fs.existsSync(HISTORY_PATH)) {
    return [];
  }

  let raw: string;
  try {
    raw = fs.readFileSync(HISTORY_PATH, "utf8");
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(`Could not read saved dictation history: ${detail}`);
  }

  if (!raw.trim()) {
    return [];
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Saved dictation history file contains invalid JSON.");
  }

  if (!Array.isArray(parsed)) {
    throw new Error("Saved dictation history file has an unexpected format.");
  }

  return parsed as DictationHistoryItem[];
}

function writeHistoryUnsafe(items: DictationHistoryItem[]): void {
  ensureDirAndMigrateUnsafe();
  const tmpPath = `${HISTORY_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(items, null, 2), { encoding: "utf8", mode: 0o600 });
  fs.renameSync(tmpPath, HISTORY_PATH);
}

export async function loadHistory(): Promise<DictationHistoryItem[]> {
  return withHistoryLock(() => readHistoryUnsafe());
}

export async function getLatestHistoryItem(): Promise<DictationHistoryItem | undefined> {
  const items = await loadHistory();
  return items[0];
}

export async function updateHistoryItemCleanText(
  id: string,
  newCleanText: string,
  cleanupStyle?: string,
): Promise<DictationHistoryItem[]> {
  return withHistoryLock(() => {
    const trimmed = newCleanText.trim();
    const wordCount = trimmed.length > 0 ? trimmed.split(/\s+/).length : 0;
    const items = readHistoryUnsafe().map((item) =>
      item.id === id
        ? {
            ...item,
            cleanText: trimmed,
            wordCount,
            cleanupStyle: cleanupStyle ?? item.cleanupStyle,
          }
        : item,
    );
    writeHistoryUnsafe(items);
    return items;
  });
}

export async function deleteHistoryItem(id: string): Promise<DictationHistoryItem[]> {
  return withHistoryLock(() => {
    const items = readHistoryUnsafe().filter((item) => item.id !== id);
    writeHistoryUnsafe(items);
    return items;
  });
}

export async function clearHistory(): Promise<void> {
  await withHistoryLock(() => {
    writeHistoryUnsafe([]);
  });
}

export async function consumePendingPaste(): Promise<PendingPastePayload | null> {
  if (!fs.existsSync(PENDING_PASTE_PATH)) {
    return null;
  }
  try {
    const raw = fs.readFileSync(PENDING_PASTE_PATH, "utf8");
    fs.rmSync(PENDING_PASTE_PATH, { force: true });
    const parsed = JSON.parse(raw) as PendingPastePayload;
    if (!parsed || typeof parsed.text !== "string") {
      return null;
    }
    if (typeof parsed.createdAtMs === "number" && Date.now() - parsed.createdAtMs > 30_000) {
      return null;
    }
    return parsed;
  } catch {
    fs.rmSync(PENDING_PASTE_PATH, { force: true });
    return null;
  }
}

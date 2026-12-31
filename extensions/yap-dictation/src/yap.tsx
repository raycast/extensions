import { Action, ActionPanel, getApplications, open, showToast, Toast } from "@raycast/api";
import { executeSQL } from "@raycast/utils";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** Where to get Yap, counted by yapapp.cc and landing on the Raycast welcome page. */
export const GET_YAP_URL = "https://yapapp.cc/from/raycast";

/**
 * Yap keeps its dictation history and custom vocabulary (Words) in one folder per edition on the Mac:
 * the direct download and Setapp editions in Application Support, and the Mac App Store edition inside
 * its sandbox container. Everything stays strictly on this Mac.
 */
export type YapFolder = Readonly<{ dir: string; label: string }>;

function yapFolders(home = homedir()): YapFolder[] {
  return [
    { dir: join(home, "Library/Application Support/Yap"), label: "Direct / Setapp" },
    {
      dir: join(home, "Library/Containers/cc.yapapp.mac/Data/Library/Application Support/Yap"),
      label: "Mac App Store",
    },
  ];
}

function historyFileForDir(dir: string): string {
  return join(dir, "dictation-history/history.sqlite");
}

function wordsFileForDir(dir: string): string {
  return join(dir, "custom-words.json");
}

/** The bundle ids of Yap's editions: direct download, Mac App Store, Setapp. */
const BUNDLE_IDS = ["co.founden.verba.desktop", "cc.yapapp.mac", "cc.yapapp.mac-setapp"];

export type Dictation = {
  id: string;
  text: string;
  /** Milliseconds since 1970, when Yap saved it. */
  created_at: number;
  /** What Yap did with it: inserted or sent (typed), copied (Mac App Store edition), kept, saved, or why it was not typed. */
  status: string;
  word_count: number;
};

export type CustomWord = {
  word: string;
  heard: string[];
};

type DeclinedWord = {
  word: string;
  heard: string;
};

type WordsStore = {
  words: CustomWord[];
  declined: DeclinedWord[];
};

// Limits applied by the desktop dictation engine when it loads the shared vocabulary.
const MAX_WORD_LENGTH = 64;
const MAX_FORMS = 12;
const MAX_WORDS = 1000;
export const WORDS_SAVED = "If Yap was running, reopen it before editing Words there.";

export function historyFiles(home = homedir()): string[] {
  return yapFolders(home)
    .map(({ dir }) => historyFileForDir(dir))
    .filter((file) => existsSync(file));
}

function folderActivity(dir: string): { hasData: number; dataMtime: number; dirMtime: number } {
  let dataMtime = 0;
  for (const file of [
    wordsFileForDir(dir),
    historyFileForDir(dir),
    `${historyFileForDir(dir)}-wal`,
    `${historyFileForDir(dir)}-shm`,
  ]) {
    try {
      const mtime = statSync(file).mtimeMs;
      if (mtime > dataMtime) dataMtime = mtime;
    } catch {
      continue;
    }
  }
  let dirMtime = 0;
  try {
    dirMtime = statSync(dir).mtimeMs;
  } catch {
    dirMtime = 0;
  }
  return { hasData: dataMtime > 0 ? 1 : 0, dataMtime, dirMtime };
}

/** Choose once when a command opens. A new dictation can change the newest folder at any time. */
export function activeYapFolder(home = homedir()): YapFolder | null {
  const existing = yapFolders(home).filter(({ dir }) => existsSync(dir));
  existing.sort((a, b) => {
    const fa = folderActivity(a.dir);
    const fb = folderActivity(b.dir);
    if (fb.hasData !== fa.hasData) return fb.hasData - fa.hasData;
    if (fb.dataMtime !== fa.dataMtime) return fb.dataMtime - fa.dataMtime;
    return fb.dirMtime - fa.dirMtime;
  });
  return existing[0] ?? null;
}

function readWordsText(file: string): string | null {
  try {
    return readFileSync(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

function loadWordsStore(folder: YapFolder) {
  if (!existsSync(folder.dir)) throw new Error("This Yap folder is no longer available. Reopen the command.");
  const file = wordsFileForDir(folder.dir);
  const text = readWordsText(file);
  const store = parseWordsStore(text);
  function save() {
    const tmp = `${file}.${randomUUID()}.tmp`;
    try {
      writeFileSync(tmp, `${JSON.stringify(store)}\n`, { flag: "wx", mode: 0o600 });
      // Yap does not use an external lockfile for custom-words.json; this optimistic check before
      // atomic rename catches concurrent edits in practice, with a narrow TOCTOU window if Yap writes simultaneously.
      if (readWordsText(file) !== text) throw new Error("Yap Words changed during the save. Please try again.");
      renameSync(tmp, file);
    } finally {
      rmSync(tmp, { force: true });
    }
  }
  return { store, save };
}

function parseWordsStore(text: string | null): WordsStore {
  if (text === null) return { words: [], declined: [] };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("Could not parse custom-words.json. Existing vocabulary was not modified.");
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("Unexpected custom-words.json format. Existing vocabulary was not modified.");
  }
  // Never save a filtered subset over entries we could not read. Keep other fields intact.
  const raw = parsed as Partial<WordsStore>;
  if (
    !Array.isArray(raw.words) ||
    !raw.words.every(
      (item) =>
        typeof item?.word === "string" && Array.isArray(item.heard) && item.heard.every((h) => typeof h === "string"),
    ) ||
    (raw.declined !== undefined &&
      (!Array.isArray(raw.declined) ||
        !raw.declined.every((item) => typeof item?.word === "string" && typeof item.heard === "string")))
  ) {
    throw new Error("Unexpected entry in custom-words.json. Existing vocabulary was not modified.");
  }
  return { ...raw, words: raw.words, declined: raw.declined ?? [] };
}

export function readCustomWords(folder: YapFolder | null): { words: CustomWord[]; error?: string } {
  if (!folder) return { words: [] };
  try {
    return { words: loadWordsStore(folder).store.words };
  } catch (err) {
    return { words: [], error: err instanceof Error ? err.message : String(err) };
  }
}

/** Adds or updates a custom word (and optional misheard spellings) in Yap's local custom-words.json. */
export function addCustomWord(
  folder: YapFolder | null,
  rawWord: string,
  rawHeard: string[] = [],
): {
  status: "added" | "updated" | "exists" | "missing_yap" | "invalid" | "error";
  word: string;
  message?: string;
  field?: "heard";
} {
  const clean = (s: string) => s.normalize("NFC").trim().replace(/\s+/g, " ");
  const word = clean(rawWord);
  if (!/[\p{L}\p{N}]/u.test(word)) return { status: "invalid", word, message: "Enter a word or phrase to add." };
  if (word.length > MAX_WORD_LENGTH) {
    return { status: "invalid", word, message: `Use at most ${MAX_WORD_LENGTH} characters.` };
  }
  if (!folder) return { status: "missing_yap", word };

  try {
    const { store, save } = loadWordsStore(folder);
    const existing = store.words.find((item) => item.word.toLowerCase() === word.toLowerCase());
    if (!existing && store.words.length >= MAX_WORDS) {
      return { status: "invalid", word, message: `Yap already has ${MAX_WORDS} words. Remove a word first.` };
    }
    const entry = existing ?? { word, heard: [] };
    const originalCount = entry.heard.length;
    for (const h of rawHeard.map(clean)) {
      if (
        !h ||
        h.toLowerCase() === word.toLowerCase() ||
        entry.heard.some((form) => form.toLowerCase() === h.toLowerCase())
      )
        continue;
      if (h.length > MAX_WORD_LENGTH || !/[\p{L}\p{N}]/u.test(h)) {
        return {
          status: "invalid",
          field: "heard",
          word,
          message: `Use a word or phrase of at most ${MAX_WORD_LENGTH} characters for each spelling.`,
        };
      }
      if (entry.heard.length >= MAX_FORMS)
        return {
          status: "invalid",
          field: "heard",
          word,
          message: `Yap supports up to ${MAX_FORMS} spellings per word.`,
        };
      entry.heard.push(h);
    }
    if (existing && entry.heard.length === originalCount) return { status: "exists", word: entry.word };
    if (!existing) store.words.push(entry);
    save();
    return { status: existing ? "updated" : "added", word: entry.word };
  } catch (err) {
    return { status: "error", word, message: err instanceof Error ? err.message : String(err) };
  }
}

/** Removes a custom word from Yap's local custom-words.json. */
export function removeCustomWord(
  folder: YapFolder,
  selected: CustomWord,
): { status: "removed" | "changed" | "error"; message?: string } {
  try {
    const { store, save } = loadWordsStore(folder);
    const index = store.words.findIndex((item) => item.word === selected.word);
    const current = store.words[index];
    if (
      !current ||
      current.heard.length !== selected.heard.length ||
      current.heard.some((h, i) => h !== selected.heard[i])
    ) {
      return { status: "changed", message: "The entry changed or was already removed. Check the refreshed list." };
    }
    store.words.splice(index, 1);
    save();
    return { status: "removed" };
  } catch (err) {
    return { status: "error", message: err instanceof Error ? err.message : String(err) };
  }
}

const columns = "id, text, created_at, status, word_count";

/** Dictations with text, newest first, from every Yap edition on this Mac. */
export async function readDictations(limit: number): Promise<Dictation[]> {
  const files = historyFiles();
  const lists = await Promise.all(
    files.map((file) =>
      executeSQL<Dictation>(
        file,
        `SELECT ${columns} FROM dictations WHERE length(trim(text)) > 0 ORDER BY created_at DESC LIMIT ${Math.max(1, Math.floor(limit))}`,
      ),
    ),
  );
  return lists
    .flat()
    .sort((a, b) => b.created_at - a.created_at)
    .slice(0, limit);
}

/** The newest dictation with text, or null when Yap has none on this Mac. */
export async function lastDictation(): Promise<Dictation | null> {
  const [newest] = await readDictations(1);
  return newest ?? null;
}

/** A short note for a dictation Yap did not type into an app itself, or null when it did. */
export function statusLabel(status: string): string | null {
  if (status === "inserted" || status === "sent" || status === "copied") return null;
  if (status === "kept") return "Kept";
  if (status === "saved") return "Saved";
  if (status === "focus-changed") return "Not typed: focus changed";
  return "Not typed";
}

/** The installed Yap app, whichever edition, or null. */
export async function findYap() {
  const apps = await getApplications();
  return apps.find((app) => app.bundleId && BUNDLE_IDS.includes(app.bundleId)) ?? null;
}

/** The toast and action shown when Yap is not on this Mac. */
export async function showYapMissing(message = "Yap has no dictations on this Mac yet") {
  await showToast({
    style: Toast.Style.Failure,
    title: message,
    message: "Get Yap, the offline dictation app for Mac",
    primaryAction: { title: "Get Yap for Mac", onAction: () => open(GET_YAP_URL) },
  });
}

export function GetYapAction() {
  return <Action.OpenInBrowser title="Get Yap for Mac" url={GET_YAP_URL} />;
}

export function GetYapPanel() {
  return (
    <ActionPanel>
      <GetYapAction />
    </ActionPanel>
  );
}

import { Action, ActionPanel, getApplications, open, showToast, Toast } from "@raycast/api";
import { executeSQL } from "@raycast/utils";
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** Where to get Yap, counted by yapapp.cc and landing on the Raycast welcome page. */
export const GET_YAP_URL = "https://yapapp.cc/from/raycast";

/**
 * Yap keeps its dictation history and custom vocabulary (Words) in one folder per edition on the Mac:
 * the direct download and Setapp editions in Application Support, and the Mac App Store edition inside
 * its sandbox container. Everything stays strictly on this Mac.
 */
function yapDataDirs(home = homedir()): string[] {
  return [
    join(home, "Library/Application Support/Yap"),
    join(home, "Library/Containers/cc.yapapp.mac/Data/Library/Application Support/Yap"),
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

const MAX_WORD_LENGTH = 80;
const MAX_DECLINED = 2000;

export function historyFiles(home = homedir()): string[] {
  return yapDataDirs(home)
    .map(historyFileForDir)
    .filter((file) => existsSync(file));
}

function dirMtime(dir: string): number {
  let latest = 0;
  for (const file of [wordsFileForDir(dir), historyFileForDir(dir), `${historyFileForDir(dir)}-wal`, dir]) {
    try {
      const mtime = statSync(file).mtimeMs;
      if (mtime > latest) latest = mtime;
    } catch {
      continue;
    }
  }
  return latest;
}

/** The active Yap data folder on this Mac (newest by mtime across Direct/Setapp and Mac App Store), or null. */
export function activeYapDir(home = homedir()): string | null {
  const existing = yapDataDirs(home).filter((dir) => existsSync(dir));
  if (existing.length === 0) return null;
  existing.sort((a, b) => dirMtime(b) - dirMtime(a));
  return existing[0];
}

function parseWordsStore(file: string): WordsStore {
  if (!existsSync(file)) return { words: [], declined: [] };
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(file, "utf8"));
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new Error(`Could not parse custom-words.json (${reason}). Existing vocabulary was not modified.`);
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("Unexpected custom-words.json format. Existing vocabulary was not modified.");
  }
  const raw = parsed as { words?: unknown; declined?: unknown };
  const words: CustomWord[] = Array.isArray(raw.words)
    ? raw.words
        .filter(
          (item): item is CustomWord =>
            typeof item === "object" &&
            item !== null &&
            typeof (item as CustomWord).word === "string" &&
            Array.isArray((item as CustomWord).heard) &&
            (item as CustomWord).heard.every((h) => typeof h === "string"),
        )
        .map((item) => ({ word: item.word, heard: [...item.heard] }))
    : [];
  const declined: DeclinedWord[] = Array.isArray(raw.declined)
    ? raw.declined
        .filter(
          (item): item is DeclinedWord =>
            typeof item === "object" &&
            item !== null &&
            typeof (item as DeclinedWord).word === "string" &&
            typeof (item as DeclinedWord).heard === "string",
        )
        .map((item) => ({ word: item.word, heard: item.heard }))
        .slice(-MAX_DECLINED)
    : [];
  return { words, declined };
}

function saveWordsStore(dir: string, store: WordsStore): void {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const target = wordsFileForDir(dir);
  const tmp = `${target}.tmp`;
  writeFileSync(tmp, `${JSON.stringify({ words: store.words, declined: store.declined })}\n`, { mode: 0o600 });
  renameSync(tmp, target);
}

/** Reads local custom vocabulary entries from the active Yap folder on this Mac. */
export function readCustomWords(home = homedir()): { words: CustomWord[]; error?: string } {
  const dir = activeYapDir(home);
  if (!dir) return { words: [] };
  try {
    return { words: parseWordsStore(wordsFileForDir(dir)).words };
  } catch (err) {
    return { words: [], error: err instanceof Error ? err.message : String(err) };
  }
}

/** Adds or updates a custom word (and optional misheard spellings) in Yap's local custom-words.json. */
export function addCustomWord(
  rawWord: string,
  rawHeard: string[] = [],
  home = homedir(),
): { status: "added" | "updated" | "exists" | "missing_yap" | "invalid" | "error"; word: string; message?: string } {
  const word = rawWord.trim().replace(/\s+/g, " ");
  if (!word) return { status: "invalid", word: "", message: "Enter a word or phrase to add." };
  if (word.length > MAX_WORD_LENGTH) {
    return { status: "invalid", word, message: `Keep custom words under ${MAX_WORD_LENGTH} characters.` };
  }
  const dir = activeYapDir(home);
  if (!dir) return { status: "missing_yap", word };

  const cleanedHeard = [
    ...new Set(
      rawHeard
        .map((h) => h.trim().replace(/\s+/g, " "))
        .filter((h) => h.length > 0 && h.length <= MAX_WORD_LENGTH && h.toLowerCase() !== word.toLowerCase()),
    ),
  ];

  try {
    const store = parseWordsStore(wordsFileForDir(dir));
    const index = store.words.findIndex((item) => item.word.toLowerCase() === word.toLowerCase());
    if (index >= 0) {
      const existing = store.words[index];
      const mergedHeard = [...existing.heard];
      let changed = false;
      for (const h of cleanedHeard) {
        if (!mergedHeard.some((e) => e.toLowerCase() === h.toLowerCase())) {
          mergedHeard.push(h);
          changed = true;
        }
      }
      if (!changed) return { status: "exists", word: existing.word };
      store.words[index] = { word: existing.word, heard: mergedHeard };
      saveWordsStore(dir, store);
      return { status: "updated", word: existing.word };
    }

    store.words.push({ word, heard: cleanedHeard });
    saveWordsStore(dir, store);
    return { status: "added", word };
  } catch (err) {
    return { status: "error", word, message: err instanceof Error ? err.message : String(err) };
  }
}

/** Removes a custom word from Yap's local custom-words.json. */
export function removeCustomWord(
  word: string,
  home = homedir(),
): { status: "removed" | "not_found" | "error"; message?: string } {
  const dir = activeYapDir(home);
  if (!dir) return { status: "not_found" };
  try {
    const store = parseWordsStore(wordsFileForDir(dir));
    const next = store.words.filter((item) => item.word.toLowerCase() !== word.toLowerCase());
    if (next.length === store.words.length) return { status: "not_found" };
    saveWordsStore(dir, { words: next, declined: store.declined });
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

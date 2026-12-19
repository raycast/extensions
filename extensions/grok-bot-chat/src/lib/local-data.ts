import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { homedir } from "node:os";
import { decodeBase32, encodeBase32 } from "./base32";
import { previewText } from "./plain-text";
import type { LocalReadResult } from "./present-bots";
import type { LocalBot, Message } from "./types";

const SLICE_PREFIX = "sand.client.slice.";
const PERSISTENCE_DIR = "sand-client-persistence";
const MAX_SLICE_BYTES = 8 * 1024 * 1024;
const MAX_MESSAGES = 30;
const MAX_MESSAGE_CHARS = 4_000;

export function defaultGrokBotDataDir(home = homedir()): string {
  return path.join(home, "Library", "Application Support", "Grok Bot");
}

export function grokBotAppPaths(home = homedir()): string[] {
  return [path.join("/Applications", "Grok Bot.app"), path.join(home, "Applications", "Grok Bot.app")];
}

export async function pathExists(target: string): Promise<boolean> {
  try {
    const info = await stat(target);
    return info.isDirectory() || info.isFile();
  } catch {
    return false;
  }
}

export async function isGrokBotInstalled(candidates = grokBotAppPaths()): Promise<boolean> {
  for (const candidate of candidates) {
    if (await pathExists(candidate)) return true;
  }
  return false;
}

type SliceFile = { key: string; filePath: string };

/**
 * Reads Grok Bot's local cache. This function only reads files.
 * A format it does not understand comes back as unreadable, never as invented bots.
 */
export async function readLocalGrokBots(dataDir: string): Promise<LocalReadResult> {
  let dataStat;
  try {
    dataStat = await stat(dataDir);
  } catch (error) {
    return isEnoent(error) ? { status: "missing" } : { status: "unreadable" };
  }
  if (!dataStat.isDirectory()) return { status: "unreadable" };

  const persistenceDir = await resolvePersistenceDir(dataDir);
  if (!persistenceDir) return { status: "unreadable" };

  let slices: SliceFile[];
  try {
    slices = await listSlices(persistenceDir);
  } catch (error) {
    return isEnoent(error) ? { status: "unreadable" } : { status: "unreadable" };
  }
  if (slices.length === 0) return { status: "unreadable" };

  const accountPrefix = await accountPrefixFor(slices);
  if (!accountPrefix) return { status: "unreadable" };

  const rosterSlice = slices.find((slice) => slice.key === `${accountPrefix}roster.last-roster`);
  const rosterValue = await readSliceValue(rosterSlice);
  if (!isRecord(rosterValue) || !Array.isArray(rosterValue.rows)) return { status: "unreadable" };

  const parsedRows: Record<string, unknown>[] = [];
  let invalidRows = 0;
  for (const row of rosterValue.rows) {
    if (!isRecord(row)) {
      invalidRows += 1;
      continue;
    }
    if (row.isRemovedFromSidebar === true) continue;
    if (typeof row.id !== "string" || !row.id.trim() || typeof row.name !== "string" || !row.name.trim()) {
      invalidRows += 1;
      continue;
    }
    parsedRows.push(row);
  }
  if (parsedRows.length === 0 && invalidRows > 0) return { status: "unreadable" };

  const pinnedIds = await readPinnedIds(slices, accountPrefix);
  const bots: LocalBot[] = [];
  for (const row of parsedRows) {
    const id = (row.id as string).trim();
    const name = (row.name as string).trim();
    const transcriptSlice = slices.find((slice) => slice.key === `${accountPrefix}transcript.replicas.${id}`);
    const messages = await readMessages(transcriptSlice);
    const fromMessages = messages.length > 0 ? previewText(messages[messages.length - 1].text) : undefined;
    const fromCache = textFromLastEntry(row.lastEntry);
    bots.push({
      id,
      name,
      lastMessagePreview: fromMessages ?? fromCache,
      unreadCount: finiteCount(row.unreadCount),
      pinned: pinnedIds ? pinnedIds.has(id) : undefined,
      messages,
    });
  }

  return { status: "ok", bots };
}

async function resolvePersistenceDir(dataDir: string): Promise<string | null> {
  const nested = path.join(dataDir, PERSISTENCE_DIR);
  if (await isDirectory(nested)) return nested;
  if (!(await isDirectory(dataDir))) return null;
  try {
    const names = await readdir(dataDir);
    if (names.some((name) => name.endsWith(".blob"))) return dataDir;
  } catch {
    return null;
  }
  return null;
}

async function listSlices(dir: string): Promise<SliceFile[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const slices: SliceFile[] = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".blob")) continue;
    const key = decodeBase32(entry.name.slice(0, -".blob".length));
    if (!key?.startsWith(SLICE_PREFIX)) continue;
    slices.push({ key, filePath: path.join(dir, entry.name) });
  }
  return slices;
}

async function accountPrefixFor(slices: SliceFile[]): Promise<string | null> {
  const slotSlice = slices.find((slice) => slice.key === `${SLICE_PREFIX}client-meta.account-slot`);
  const slotValue = await readSliceValue(slotSlice);
  const slot = typeof slotValue === "string" ? slotValue.trim() : "";
  if (slot) {
    const candidates = accountPrefixCandidates(slot);
    return candidates.find((prefix) => slices.some((slice) => slice.key.startsWith(prefix))) ?? candidates[0];
  }

  const accounts = new Set<string>();
  for (const slice of slices) {
    const match = /^sand\.client\.slice\.account\.([^.]+)\./.exec(slice.key);
    if (match?.[1]) accounts.add(match[1]);
  }
  if (accounts.size !== 1) return null;
  return `${SLICE_PREFIX}account.${[...accounts][0]}.`;
}

function accountPrefixCandidates(slot: string): string[] {
  const prefixes = [`${SLICE_PREFIX}account.${encodeURIComponent(slot)}.`];
  if (!slot.includes("%")) prefixes.push(`${SLICE_PREFIX}account.${slot}.`);
  try {
    const decoded = decodeURIComponent(slot);
    const encoded = `${SLICE_PREFIX}account.${encodeURIComponent(decoded)}.`;
    if (!prefixes.includes(encoded)) prefixes.push(encoded);
  } catch {
    // The slot is not percent-encoded.
  }
  return prefixes;
}

async function readPinnedIds(slices: SliceFile[], accountPrefix: string): Promise<Set<string> | undefined> {
  const slice = slices.find((item) => item.key === `${accountPrefix}ui-agent-refs`);
  const value = await readSliceValue(slice);
  if (!isRecord(value) || !Array.isArray(value.pinnedAgentIds)) return undefined;
  const ids = value.pinnedAgentIds.filter((id): id is string => typeof id === "string" && id.length > 0);
  if (ids.length !== value.pinnedAgentIds.length) return undefined;
  return new Set(ids);
}

async function readMessages(slice: SliceFile | undefined): Promise<Message[]> {
  const value = await readSliceValue(slice);
  if (!isRecord(value) || !Array.isArray(value.entries)) return [];
  const messages: Message[] = [];
  for (const entry of value.entries) {
    const message = toMessage(entry);
    if (message) messages.push(message);
  }
  messages.sort((a, b) => (a.createdAt ?? "").localeCompare(b.createdAt ?? ""));
  return messages.slice(-MAX_MESSAGES);
}

function toMessage(entry: unknown): Message | undefined {
  if (!isRecord(entry)) return undefined;
  const createdAt = timestampToIso(entry.timestampMs);
  if (entry.kind === "message" && entry.role === "user" && entry.fromAgent == null) {
    const text = clip(textContent(entry.content));
    if (!text) return undefined;
    return { role: "user", text, createdAt };
  }
  if (entry.kind === "message" && (entry.role === "assistant" || entry.role === "bot") && entry.fromAgent == null) {
    const text = clip(textContent(entry.content));
    if (!text) return undefined;
    return { role: "bot", text, createdAt };
  }
  if (entry.kind === "send-message" && isRecord(entry.message)) {
    const text = clip(textContent(entry.message.content));
    if (!text) return undefined;
    return { role: "bot", text, createdAt };
  }
  return undefined;
}

function textContent(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) {
    return value
      .map((part) => textContent(part))
      .filter(Boolean)
      .join("\n")
      .trim();
  }
  if (isRecord(value) && typeof value.text === "string") return value.text.trim();
  return "";
}

function textFromLastEntry(value: unknown): string | undefined {
  if (!isRecord(value)) return undefined;
  const text = typeof value.text === "string" ? value.text : "";
  return previewText(text);
}

function finiteCount(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return undefined;
  return value;
}

function timestampToIso(value: unknown): string | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return undefined;
  return date.toISOString();
}

function clip(text: string): string {
  if (text.length <= MAX_MESSAGE_CHARS) return text;
  return `${text.slice(0, MAX_MESSAGE_CHARS - 1).trimEnd()}…`;
}

async function readSliceValue(slice: SliceFile | undefined): Promise<unknown> {
  if (!slice) return undefined;
  try {
    const info = await stat(slice.filePath);
    if (!info.isFile() || info.size > MAX_SLICE_BYTES) return undefined;
    const raw = (await readFile(slice.filePath, "utf8")).replace(/^\uFEFF/, "");
    return unwrapSlice(JSON.parse(raw) as unknown);
  } catch {
    return undefined;
  }
}

function unwrapSlice(parsed: unknown): unknown {
  const value = isRecord(parsed) && "value" in parsed ? parsed.value : parsed;
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return value;
  }
}

async function isDirectory(target: string): Promise<boolean> {
  try {
    const info = await stat(target);
    return info.isDirectory();
  } catch {
    return false;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isEnoent(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

/** Used by tests to build the same filenames the reader looks up. */
export function cacheFileName(sliceKey: string): string {
  return `${encodeBase32(sliceKey)}.blob`;
}

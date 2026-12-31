import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { applyEdits, FormattingOptions, modify, parse, ParseError, printParseErrorCode } from "./jsonc";

/**
 * Reading and writing OpenCode JSON/JSONC config files.
 *
 * Edits go through jsonc-parser's `modify`, so comments, key order and formatting outside the
 * changed path are kept. Every write is atomic (temp file + rename), follows symlinks so dotfile
 * managers keep working, and backs up the previous content first.
 */

export type JsonPath = (string | number)[];
export type JsonObject = Record<string, unknown>;

export interface ConfigParseError {
  message: string;
  offset: number;
  length: number;
}

export interface ConfigDocument {
  path: string;
  exists: boolean;
  text: string;
  data: JsonObject;
  errors: ConfigParseError[];
}

/** One change to apply. `value: undefined` removes the property or array element. */
export interface Change {
  path: JsonPath;
  value: unknown;
  /** Where to insert a new property among its siblings (default: at the end). */
  insertAt?: number;
}

export const SCHEMA_URLS = {
  opencode: "https://opencode.ai/config.json",
  cli: "https://opencode.ai/v2/cli.json",
} as const;

export function parseConfigText(text: string): { data: JsonObject; errors: ConfigParseError[] } {
  const raw: ParseError[] = [];
  const value = parse(text, raw, { allowTrailingComma: true, disallowComments: false, allowEmptyContent: true });
  const errors: ConfigParseError[] = raw.map((e) => ({
    message: printParseErrorCode(e.error),
    offset: e.offset,
    length: e.length,
  }));
  const data = value && typeof value === "object" && !Array.isArray(value) ? (value as JsonObject) : {};
  if (value !== undefined && (typeof value !== "object" || Array.isArray(value) || value === null)) {
    errors.push({ message: "RootIsNotAnObject", offset: 0, length: 0 });
  }
  return { data, errors };
}

export async function readConfigFile(filePath: string): Promise<ConfigDocument> {
  let text: string;
  try {
    text = await fs.readFile(filePath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return { path: filePath, exists: false, text: "", data: {}, errors: [] };
    }
    throw error;
  }
  return { path: filePath, exists: true, text, ...parseConfigText(text) };
}

/** Infer indentation and line endings from existing text so edits blend in. */
export function detectFormatting(text: string): FormattingOptions {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const indented = text.split(/\r?\n/).find((line) => /^[ \t]+\S/.test(line));
  if (indented?.startsWith("\t")) return { insertSpaces: false, tabSize: 1, eol };
  const width = indented ? indented.length - indented.trimStart().length : 2;
  return { insertSpaces: true, tabSize: Math.min(Math.max(width, 1), 8), eol };
}

/** Initial content for a config file that doesn't exist yet. */
export function newConfigText(kind: keyof typeof SCHEMA_URLS = "opencode"): string {
  return `{\n  "$schema": "${SCHEMA_URLS[kind]}"\n}\n`;
}

/** Apply changes to JSONC text, preserving everything that isn't touched. */
export function applyChanges(text: string, changes: Change[]): string {
  let result = text.trim() === "" ? "{}\n" : text;
  const formattingOptions = detectFormatting(result);
  for (const change of changes) {
    const data = parseConfigText(result).data;
    if (change.value === undefined) {
      // Removing something that isn't there is a no-op (jsonc-parser would throw).
      if (getAt(data, change.path) === undefined) continue;
    } else {
      // A scalar parent (e.g. `"theme": null` or `"formatter": true`) can't hold a child: turn the
      // first such ancestor into an empty object/array before setting the nested value.
      for (let i = 1; i < change.path.length; i++) {
        const ancestor = getAt(data, change.path.slice(0, i));
        if (ancestor === undefined) break;
        if (ancestor === null || typeof ancestor !== "object") {
          const container = typeof change.path[i] === "number" ? [] : {};
          result = applyEdits(result, modify(result, change.path.slice(0, i), container, { formattingOptions }));
          break;
        }
      }
    }
    const insertAt = change.insertAt;
    const getInsertionIndex = insertAt === undefined ? undefined : (keys: string[]) => Math.min(insertAt, keys.length);
    result = applyEdits(result, modify(result, change.path, change.value, { formattingOptions, getInsertionIndex }));
  }
  if (text.endsWith("\n") || text.trim() === "") {
    if (!result.endsWith("\n")) result += formattingOptions.eol ?? "\n";
  }
  return result;
}

export function setValue(text: string, jsonPath: JsonPath, value: unknown): string {
  return applyChanges(text, [{ path: jsonPath, value }]);
}

export function removeValue(text: string, jsonPath: JsonPath): string {
  return applyChanges(text, [{ path: jsonPath, value: undefined }]);
}

/** Read a value at a path from parsed data. */
export function getAt(data: unknown, jsonPath: JsonPath): unknown {
  let current: unknown = data;
  for (const key of jsonPath) {
    if (current === null || typeof current !== "object") return undefined;
    current = (current as Record<string | number, unknown>)[key];
  }
  return current;
}

// ---------------------------------------------------------------------------------------------
// Writing and backups
// ---------------------------------------------------------------------------------------------

export interface WriteOptions {
  /** Root folder for backups, e.g. Raycast's `environment.supportPath/backups`. */
  backupDir: string;
  /** Backups kept per file. Older ones are removed. */
  keepBackups?: number;
  now?: Date;
}

export interface WriteResult {
  path: string;
  changed: boolean;
  backupPath?: string;
}

export interface BackupEntry {
  path: string;
  createdAt: Date;
  size: number;
}

async function realTarget(filePath: string): Promise<string> {
  try {
    return await fs.realpath(filePath);
  } catch {
    return path.resolve(filePath);
  }
}

function backupFolder(backupDir: string, targetPath: string): string {
  const hash = crypto.createHash("sha1").update(targetPath).digest("hex").slice(0, 12);
  return path.join(backupDir, hash);
}

function stamp(date: Date): string {
  return date.toISOString().replace(/[:.]/g, "-");
}

async function readIfExists(filePath: string): Promise<string | undefined> {
  try {
    return await fs.readFile(filePath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

export async function backupFile(filePath: string, options: WriteOptions): Promise<string | undefined> {
  const target = await realTarget(filePath);
  const content = await readIfExists(target);
  if (content === undefined) return undefined;
  const folder = backupFolder(options.backupDir, target);
  await fs.mkdir(folder, { recursive: true });
  await fs.writeFile(path.join(folder, "source.txt"), target, "utf8");
  let backupPath = path.join(folder, `${stamp(options.now ?? new Date())}.bak`);
  for (let i = 1; await readIfExists(backupPath); i++) {
    backupPath = path.join(folder, `${stamp(options.now ?? new Date())}-${i}.bak`);
  }
  // Backups can hold credentials: keep them private whatever the original's permissions.
  await fs.writeFile(backupPath, content, { encoding: "utf8", mode: 0o600 });
  await pruneBackups(folder, options.keepBackups ?? 50);
  return backupPath;
}

async function pruneBackups(folder: string, keep: number) {
  const files = (await fs.readdir(folder)).filter((f) => f.endsWith(".bak")).sort();
  const excess = files.slice(0, Math.max(0, files.length - keep));
  await Promise.all(excess.map((f) => fs.rm(path.join(folder, f), { force: true })));
}

/**
 * Atomically write a config file. Refuses to write text that doesn't parse, so a bad edit can
 * never leave OpenCode with a broken config.
 */
export async function writeConfigFile(filePath: string, text: string, options: WriteOptions): Promise<WriteResult> {
  const { errors } = parseConfigText(text);
  if (errors.length > 0) {
    throw new Error(`Refusing to write ${filePath}: the new content is not valid JSONC (${errors[0].message}).`);
  }
  return writeTextFile(filePath, text, options);
}

/** Atomically write any text file (markdown agents, commands, skills), backing up what was there. */
export async function writeTextFile(filePath: string, text: string, options: WriteOptions): Promise<WriteResult> {
  const target = await realTarget(filePath);
  const previous = await readIfExists(target);
  if (previous === text) return { path: target, changed: false };

  const backupPath = previous === undefined ? undefined : await backupFile(target, options);
  await fs.mkdir(path.dirname(target), { recursive: true });
  const temp = path.join(path.dirname(target), `.${path.basename(target)}.${process.pid}.${Date.now()}.tmp`);
  try {
    // Created readable only by the user, so a private file's content never sits in a readable
    // temp file; the final permissions are applied before it takes the target's place.
    await fs.writeFile(temp, text, { encoding: "utf8", mode: 0o600, flag: "wx" });
    const mode = previous !== undefined ? (await fs.stat(target)).mode : 0o666 & ~process.umask();
    await fs.chmod(temp, mode & 0o7777);
    await fs.rename(temp, target);
  } catch (error) {
    await fs.rm(temp, { force: true });
    throw error;
  }
  return { path: target, changed: true, backupPath };
}

/** Apply changes to a config file on disk (creating it if needed) and write it back. */
export async function updateConfigFile(
  filePath: string,
  changes: Change[],
  options: WriteOptions & { kind?: keyof typeof SCHEMA_URLS },
): Promise<WriteResult & { text: string }> {
  const doc = await readConfigFile(filePath);
  if (doc.errors.length > 0) {
    throw new Error(`${filePath} has syntax errors (${doc.errors[0].message}). Fix them before editing.`);
  }
  const base = doc.exists ? doc.text : newConfigText(options.kind);
  const text = applyChanges(base, changes);
  const result = await writeConfigFile(filePath, text, options);
  return { ...result, text };
}

export async function listBackups(filePath: string, backupDir: string): Promise<BackupEntry[]> {
  const target = await realTarget(filePath);
  const folder = backupFolder(backupDir, target);
  let files: string[];
  try {
    files = (await fs.readdir(folder)).filter((f) => f.endsWith(".bak"));
  } catch {
    return [];
  }
  const entries = await Promise.all(
    files.map(async (f) => {
      const full = path.join(folder, f);
      const stat = await fs.stat(full);
      return { path: full, createdAt: stat.mtime, size: stat.size };
    }),
  );
  return entries.sort((a, b) => b.path.localeCompare(a.path));
}

/** Restore a backup over a config file. The current content is backed up first. */
export async function restoreBackup(backupPath: string, filePath: string, options: WriteOptions): Promise<WriteResult> {
  const text = await fs.readFile(backupPath, "utf8");
  return writeConfigFile(filePath, text, options);
}

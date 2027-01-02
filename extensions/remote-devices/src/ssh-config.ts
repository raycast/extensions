import { readdir, readFile, realpath, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { isFarhopEnabled } from "./farhop-backend";
import { readFarhopJson } from "./farhop-cli";
import { parseSshConfig, SshConfigHost } from "./ssh-config-logic";

export type { SshConfigHost };
export { findSshConfigHost } from "./ssh-config-logic";

const maxIncludeDepth = 16;
const maxConfigBytes = 1_000_000;

function expandHome(input: string): string {
  if (input === "~") return os.homedir();
  if (input.startsWith("~/") || input.startsWith("~\\")) {
    return path.join(os.homedir(), input.slice(2));
  }
  return input;
}

function stripComment(line: string): string {
  const hashIndex = line.indexOf("#");
  return hashIndex === -1 ? line : line.slice(0, hashIndex);
}

function includePatterns(line: string): string[] | undefined {
  const cleaned = stripComment(line).trim();
  const match = cleaned.match(/^Include(?:\s*=\s*|\s+)(.+)$/i);
  if (!match) return undefined;

  const patterns: string[] = [];
  const tokenPattern = /"([^"]+)"|'([^']+)'|(\S+)/g;
  for (const token of match[1].matchAll(tokenPattern)) {
    const value = token[1] ?? token[2] ?? token[3];
    if (value) patterns.push(value);
  }
  return patterns;
}

function resolveIncludePattern(pattern: string): string {
  const expanded = expandHome(pattern);
  if (path.isAbsolute(expanded)) return expanded;
  return path.join(os.homedir(), ".ssh", expanded);
}

function hasGlobMagic(value: string): boolean {
  return /[*?]/.test(value);
}

function globToRegExp(pattern: string): RegExp {
  let source = "^";
  for (const character of pattern) {
    if (character === "*") source += ".*";
    else if (character === "?") source += ".";
    else source += character.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`${source}$`);
}

async function matchingIncludeFiles(pattern: string): Promise<string[]> {
  const resolved = resolveIncludePattern(pattern);
  if (!hasGlobMagic(resolved)) return [resolved];

  const root = path.parse(resolved).root;
  const parts = resolved
    .slice(root.length)
    .split(/[\\/]+/)
    .filter(Boolean);
  const matches: string[] = [];

  async function walk(current: string, index: number): Promise<void> {
    if (index >= parts.length) {
      matches.push(current);
      return;
    }

    const part = parts[index];
    if (!hasGlobMagic(part)) {
      await walk(path.join(current, part), index + 1);
      return;
    }

    let entries: string[];
    try {
      entries = await readdir(current);
    } catch {
      return;
    }

    const matcher = globToRegExp(part);
    for (const entry of entries.sort((a, b) => a.localeCompare(b))) {
      if (entry.startsWith(".") && !part.startsWith(".")) continue;
      if (!matcher.test(entry)) continue;
      await walk(path.join(current, entry), index + 1);
    }
  }

  await walk(root, 0);
  return matches;
}

async function readConfigFile(filePath: string): Promise<string | undefined> {
  try {
    const info = await stat(filePath);
    if (!info.isFile() || info.size > maxConfigBytes) return undefined;
    return await readFile(filePath, "utf8");
  } catch {
    return undefined;
  }
}

export async function flattenSshConfig(configPath: string, seen: Set<string> = new Set(), depth = 0): Promise<string> {
  if (depth > maxIncludeDepth) return "";
  const resolvedPath = path.resolve(configPath);
  let identity = resolvedPath;
  try {
    identity = await realpath(resolvedPath);
  } catch {
    return "";
  }
  if (seen.has(identity)) return "";
  seen.add(identity);

  const content = await readConfigFile(resolvedPath);
  if (content === undefined) return "";

  const chunks: string[] = [];
  for (const line of content.split(/\r?\n/)) {
    const patterns = includePatterns(line);
    if (!patterns) {
      chunks.push(line);
      continue;
    }

    for (const pattern of patterns) {
      for (const includePath of await matchingIncludeFiles(pattern)) {
        chunks.push(await flattenSshConfig(includePath, seen, depth + 1));
      }
    }
  }
  return chunks.join("\n");
}

export async function readSshConfigHosts(enabled = true): Promise<SshConfigHost[]> {
  if (!enabled) return [];
  if (isFarhopEnabled()) return readFarhopJson<SshConfigHost[]>("list-ssh-hosts");

  const configPath = path.join(os.homedir(), ".ssh", "config");
  try {
    return parseSshConfig(await flattenSshConfig(configPath));
  } catch {
    return [];
  }
}

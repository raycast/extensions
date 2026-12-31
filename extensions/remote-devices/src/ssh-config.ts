import { readdir, readFile, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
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
  if (!/[*?]/.test(resolved)) return [resolved];

  const directory = path.dirname(resolved);
  const basename = path.basename(resolved);
  if (/[*?]/.test(directory)) return [];

  try {
    const matcher = globToRegExp(basename);
    const entries = await readdir(directory);
    return entries
      .filter((entry) => matcher.test(entry))
      .map((entry) => path.join(directory, entry))
      .sort((a, b) => a.localeCompare(b));
  } catch {
    return [];
  }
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
  if (seen.has(resolvedPath)) return "";
  seen.add(resolvedPath);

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

  const configPath = path.join(os.homedir(), ".ssh", "config");
  try {
    return parseSshConfig(await flattenSshConfig(configPath));
  } catch {
    return [];
  }
}

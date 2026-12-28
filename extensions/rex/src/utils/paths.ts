import fs from "node:fs";
import path from "node:path";

function defaultIsDirectory(targetPath: string): boolean | undefined {
  try {
    return fs.statSync(targetPath).isDirectory();
  } catch {
    return undefined;
  }
}

export function resolveDirectories(paths: string[], isDirectory?: (targetPath: string) => boolean): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const rawPath of paths) {
    const trimmed = rawPath.trim();
    if (!trimmed) {
      continue;
    }

    const resolved = path.resolve(trimmed);
    const dirCheck = isDirectory ? isDirectory(resolved) : defaultIsDirectory(resolved);
    if (dirCheck === undefined) {
      continue;
    }

    const directory = dirCheck ? resolved : path.dirname(resolved);
    if (!seen.has(directory)) {
      seen.add(directory);
      result.push(directory);
    }
  }

  return result;
}

export function selectTargetDirectories(
  selectedPaths: string[],
  frontmostFolder: string | undefined,
  fallbackDir: string,
  isDirectory?: (targetPath: string) => boolean,
): string[] {
  const fromSelection = resolveDirectories(selectedPaths, isDirectory);
  if (fromSelection.length > 0) {
    return fromSelection;
  }

  if (frontmostFolder) {
    const fromWindow = resolveDirectories([frontmostFolder], isDirectory);
    if (fromWindow.length > 0) {
      return fromWindow;
    }
  }

  return [path.resolve(fallbackDir)];
}

export function normalizeSessionName(raw?: string): string | undefined {
  const trimmed = raw?.trim();
  return trimmed ? trimmed : undefined;
}

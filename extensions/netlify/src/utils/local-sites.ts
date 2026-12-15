import { accessSync, readFileSync } from 'fs';
import fs from 'fs/promises';
import path from 'path';
import parseGitConfig from 'parse-git-config';
import parseGithubURL from 'parse-github-url';

import { Directory, Remote } from './interfaces';

const SKIP_DIRS = new Set(['node_modules', '.git']);

export function parseScanPaths(
  scanPath: string,
  home: string,
): { found: string[]; missing: string[] } {
  const found: string[] = [];
  const missing: string[] = [];
  for (const raw of scanPath.split(':')) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const resolved = path.resolve(trimmed.replace(/^~(?=$|\/)/, home));
    try {
      accessSync(resolved);
      found.push(resolved);
    } catch {
      missing.push(trimmed);
    }
  }
  return { found, missing };
}

export async function findLocalSites(
  roots: string[],
  depth: number,
): Promise<Directory[]> {
  const siteDirs = new Set<string>();

  async function walk(dir: string, level: number): Promise<void> {
    let entries: string[];
    try {
      entries = await fs.readdir(dir);
    } catch {
      return;
    }
    if (entries.includes('.netlify')) siteDirs.add(dir);
    if (level >= depth) return;
    await Promise.all(
      entries
        .filter((name) => !name.startsWith('.') && !SKIP_DIRS.has(name))
        .map(async (name) => {
          const child = path.join(dir, name);
          const stat = await fs.stat(child).catch(() => null);
          if (stat?.isDirectory()) await walk(child, level + 1);
        }),
    );
  }

  await Promise.all(roots.map((root) => walk(root, 0)));

  const results = await Promise.allSettled([...siteDirs].map(describeSite));
  return results
    .flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))
    .sort((a, b) => b.lastModified - a.lastModified);
}

async function describeSite(fullPath: string): Promise<Directory> {
  const stat = await fs.stat(fullPath);
  const repoRoot = await findRepoRoot(fullPath);
  return {
    name: path.basename(repoRoot ?? fullPath),
    subpath: repoRoot ? path.relative(repoRoot, fullPath) : '',
    fullPath,
    lastModified: stat.mtimeMs,
    remotes: repoRoot ? gitRemotes(repoRoot) : [],
    siteId: await readSiteId(fullPath),
  };
}

async function findRepoRoot(dir: string): Promise<string | undefined> {
  for (let current = dir; ; current = path.dirname(current)) {
    const hasGit = await fs
      .stat(path.join(current, '.git'))
      .then(() => true)
      .catch(() => false);
    if (hasGit) return current;
    if (path.dirname(current) === current) return undefined;
  }
}

async function readSiteId(fullPath: string): Promise<string> {
  try {
    const state = JSON.parse(
      await fs.readFile(path.join(fullPath, '.netlify', 'state.json'), 'utf8'),
    );
    return typeof state.siteId === 'string' ? state.siteId : '';
  } catch {
    return '';
  }
}

function readText(file: string): string | undefined {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return undefined;
  }
}

function gitConfigPath(repoRoot: string): string {
  const dotGit = path.join(repoRoot, '.git');
  const pointer = readText(dotGit)?.match(/^gitdir:\s*(.+)$/m);
  if (!pointer) return path.join(dotGit, 'config');
  const gitDir = path.resolve(repoRoot, pointer[1].trim());
  const commonDir = readText(path.join(gitDir, 'commondir'))?.trim();
  return path.join(
    commonDir ? path.resolve(gitDir, commonDir) : gitDir,
    'config',
  );
}

function gitRemotes(repoRoot: string): Remote[] {
  const config = parseGitConfig.sync({
    cwd: '/',
    path: gitConfigPath(repoRoot),
    expandKeys: true,
  });
  return Object.entries(config.remote ?? {}).flatMap(([name, remote]) => {
    const parsed = parseGithubURL((remote as { url: string }).url);
    return parsed?.host && parsed.repo
      ? [
          {
            name,
            host: parsed.host,
            url: `https://${parsed.host}/${parsed.repo}`,
          },
        ]
      : [];
  });
}

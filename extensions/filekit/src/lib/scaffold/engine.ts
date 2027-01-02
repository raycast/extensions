import { randomUUID } from "node:crypto";
import { chmod, lstat, mkdir, open, readdir, readFile, rm } from "node:fs/promises";
import { basename, join } from "node:path";
import { looksBinary } from "../actions/paths";
import { FileKitError } from "../errors";
import { type ConflictHandlers, type CreateResult, createFolder } from "../filesystem/create";
import { runFile } from "../shell/run";
import { isRecord, type KeyValueStore, createVersionedStore, type VersionedSpec } from "../storage/versioned";
import { validateFileName } from "../validation/filename";
import type { Scaffold, ScaffoldFile } from "./types";

export const SCAFFOLD_LIMITS = { files: 500, totalBytes: 5 * 1024 * 1024, fileBytes: 1024 * 1024 };
const SKIP_DIRS = new Set([
  ".git",
  "node_modules",
  "dist",
  "build",
  ".venv",
  "venv",
  "__pycache__",
  ".next",
  "target",
  ".turbo",
  "coverage",
  ".cache",
]);
const SKIP_FILES = new Set([".DS_Store"]);

export interface ScaffoldVariables {
  project: string;
  slug: string;
  module: string;
  year: string;
  date: string;
}

export function scaffoldVariables(project: string, now: Date = new Date()): ScaffoldVariables {
  const ascii = project.normalize("NFKD").replace(/[̀-ͯ]/g, "");
  const slug =
    ascii
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "project";
  const module = slug.replace(/-/g, "_").replace(/^(\d)/, "_$1");
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    project,
    slug,
    module,
    year: String(now.getFullYear()),
    date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
  };
}

export function renderScaffoldText(text: string, vars: ScaffoldVariables): string {
  return text.replace(/\{\{(project|slug|module|year|date)\}\}/g, (_, key: keyof ScaffoldVariables) => vars[key]);
}

/** Checks a relative project path: no absolute paths, no "..", every segment a valid name. */
export function safeRelativePath(path: string): string | undefined {
  if (path.startsWith("/") || path.includes("\\")) {
    return undefined;
  }
  const segments = path.split("/").filter((s) => s !== "" && s !== ".");
  if (segments.length === 0 || segments.length > 20) {
    return undefined;
  }
  for (const segment of segments) {
    if (segment === ".." || !validateFileName(segment).ok) {
      return undefined;
    }
  }
  return segments.join("/");
}

export interface CreateProjectOptions {
  /** Absolute path of git, to run `git init`. */
  git?: string;
}

export interface CreateProjectResult {
  result: CreateResult;
  files: number;
  gitInitialized: boolean;
}

/** Creates a new project folder from a scaffold. The folder is always new; on any error it is removed again. */
export async function createProject(
  parentDir: string,
  projectName: string,
  scaffold: Scaffold,
  handlers: ConflictHandlers,
  options: CreateProjectOptions = {},
): Promise<CreateProjectResult> {
  const result = await createFolder(parentDir, projectName, handlers);
  if (result.status === "skipped") {
    return { result, files: 0, gitInitialized: false };
  }
  const root = result.path;
  const vars = scaffoldVariables(basename(root));
  try {
    for (const folder of scaffold.folders ?? []) {
      const rel = safeRelativePath(renderScaffoldText(folder, vars));
      if (!rel) {
        throw new FileKitError("invalid-name", `The template has an invalid folder: ${folder}`);
      }
      await mkdir(join(root, rel), { recursive: true });
    }
    for (const file of scaffold.files) {
      const rel = safeRelativePath(renderScaffoldText(file.path, vars));
      if (!rel) {
        throw new FileKitError("invalid-name", `The template has an invalid path: ${file.path}`);
      }
      const target = join(root, rel);
      await mkdir(join(target, ".."), { recursive: true });
      const handle = await open(target, "wx", file.executable ? 0o755 : 0o644);
      try {
        await handle.writeFile(renderScaffoldText(file.content, vars));
      } finally {
        await handle.close();
      }
      if (file.executable) {
        await chmod(target, 0o755);
      }
    }
  } catch (error) {
    await rm(root, { recursive: true, force: true });
    throw error;
  }
  let gitInitialized = false;
  if (options.git) {
    try {
      await runFile(options.git, ["init", "-q"], { cwd: root, timeoutMs: 30_000 });
      gitInitialized = true;
    } catch {
      // The project is still useful without git.
    }
  }
  return { result, files: scaffold.files.length, gitInitialized };
}

export interface FolderCapture {
  scaffold: Scaffold;
  skipped: string[];
}

/**
 * Turns a folder into a reusable project template: text files up to 1 MB, 500 files and 5 MB in all.
 * Build output, dependencies, .git, symlinks and binary files are left out. Optionally the folder's
 * own name is replaced with {{project}} in paths and contents.
 */
export async function captureFolder(dir: string, name: string, replaceName: boolean): Promise<FolderCapture> {
  const files: ScaffoldFile[] = [];
  const folders: string[] = [];
  const skipped: string[] = [];
  const original = basename(dir);
  let total = 0;
  const swap = (text: string) =>
    replaceName && original.length >= 3 ? text.split(original).join("{{project}}") : text;

  const walk = async (abs: string, rel: string) => {
    const entries = (await readdir(abs, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name));
    if (rel && entries.filter((e) => !SKIP_FILES.has(e.name)).length === 0) {
      folders.push(swap(rel));
      return;
    }
    for (const entry of entries) {
      const childRel = rel ? `${rel}/${entry.name}` : entry.name;
      const childAbs = join(abs, entry.name);
      if (SKIP_FILES.has(entry.name)) continue;
      if (entry.isSymbolicLink()) {
        skipped.push(`${childRel} (symlink)`);
        continue;
      }
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) {
          skipped.push(`${childRel}/`);
          continue;
        }
        await walk(childAbs, childRel);
        continue;
      }
      if (!entry.isFile()) continue;
      const info = await lstat(childAbs);
      if (info.size > SCAFFOLD_LIMITS.fileBytes) {
        skipped.push(`${childRel} (larger than 1 MB)`);
        continue;
      }
      const buffer = await readFile(childAbs);
      if (looksBinary(buffer.subarray(0, 8192))) {
        skipped.push(`${childRel} (binary)`);
        continue;
      }
      total += info.size;
      if (files.length >= SCAFFOLD_LIMITS.files || total > SCAFFOLD_LIMITS.totalBytes) {
        throw new FileKitError(
          "too-large",
          "The folder is too large for a project template",
          "Up to 500 text files and 5 MB in total.",
        );
      }
      files.push({
        path: swap(childRel),
        content: swap(buffer.toString("utf8")),
        ...((info.mode & 0o111) !== 0 ? { executable: true } : {}),
      });
    }
  };
  await walk(dir, "");
  if (files.length === 0 && folders.length === 0) {
    throw new FileKitError("not-supported", "The folder has no text files to save");
  }
  return {
    scaffold: {
      id: `scaffold-${randomUUID()}`,
      name: name.trim() || original,
      description: `${files.length} files from ${original}`,
      files,
      folders,
    },
    skipped,
  };
}

export function validateScaffold(value: unknown): Scaffold | undefined {
  if (!isRecord(value) || typeof value.id !== "string" || !/^scaffold-[a-f0-9-]{36}$/.test(value.id)) return undefined;
  if (typeof value.name !== "string" || !value.name.trim() || value.name.length > 60) return undefined;
  if (!Array.isArray(value.files) || value.files.length > SCAFFOLD_LIMITS.files) return undefined;
  let total = 0;
  const files: ScaffoldFile[] = [];
  for (const f of value.files) {
    if (!isRecord(f) || typeof f.path !== "string" || typeof f.content !== "string" || !safeRelativePath(f.path))
      return undefined;
    total += Buffer.byteLength(f.content);
    files.push({ path: f.path, content: f.content, ...(f.executable === true ? { executable: true } : {}) });
  }
  if (total > SCAFFOLD_LIMITS.totalBytes) return undefined;
  const folders = Array.isArray(value.folders)
    ? value.folders.filter((f): f is string => typeof f === "string" && safeRelativePath(f) !== undefined)
    : [];
  return {
    id: value.id,
    name: value.name.trim(),
    description: typeof value.description === "string" ? value.description.slice(0, 120) : "",
    files,
    folders,
    ...(value.git === true ? { git: true } : {}),
  };
}

export const userScaffoldsSpec: VersionedSpec<Scaffold[]> = {
  key: "user-scaffolds",
  version: 1,
  fallback: () => [],
  validate: (data) =>
    Array.isArray(data)
      ? data
          .map(validateScaffold)
          .filter((s): s is Scaffold => s !== undefined)
          .slice(0, 50)
      : undefined,
};

export function createScaffoldStore(storage: KeyValueStore) {
  return createVersionedStore(storage, userScaffoldsSpec);
}

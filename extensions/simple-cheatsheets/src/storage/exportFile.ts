import { mkdir, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { buildExportFilename, validateExportFilename } from "../domain/exportFilename";

export type ExportTarget =
  { ok: true; directory: string; filename: string; path: string } | { ok: false; error: string };

export class ExportTargetExistsError extends Error {
  constructor(public readonly target: ExportTarget) {
    super("A file already exists at this path.");
    this.name = "ExportTargetExistsError";
  }
}

export async function prepareExportTarget(directoryInput: string, filenameInput: string): Promise<ExportTarget> {
  const directory = directoryInput;
  if (!directoryInput.trim()) {
    return { ok: false, error: "Choose a destination folder." };
  }

  const filename = filenameInput.trim() || buildExportFilename("");
  const filenameError = validateExportFilename(filename);
  if (filenameError) {
    return { ok: false, error: filenameError };
  }

  const resolvedDirectory = resolve(directory);
  let directoryStats;
  try {
    directoryStats = await stat(resolvedDirectory);
  } catch {
    return { ok: false, error: "The selected destination folder is not accessible." };
  }
  if (!directoryStats.isDirectory()) {
    return { ok: false, error: "The selected destination is not a folder." };
  }

  return {
    ok: true,
    directory: resolvedDirectory,
    filename,
    path: join(resolvedDirectory, filename),
  };
}

export async function writeMarkdownExport(target: ExportTarget, markdown: string): Promise<void> {
  if (!target.ok) {
    throw new Error(target.error);
  }
  try {
    await mkdir(dirname(target.path), { recursive: true });
    await writeFile(target.path, markdown, { encoding: "utf-8", flag: "wx" });
  } catch (error) {
    if (isNodeError(error) && error.code === "EEXIST") {
      throw new ExportTargetExistsError(target);
    }
    throw error;
  }
}

export async function overwriteMarkdownExport(target: ExportTarget, markdown: string): Promise<void> {
  if (!target.ok) {
    throw new Error(target.error);
  }
  await writeFile(target.path, markdown, { encoding: "utf-8" });
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error;
}

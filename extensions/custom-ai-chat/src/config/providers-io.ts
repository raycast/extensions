import fs from "node:fs/promises";
import path from "node:path";
import { isSeq, parseDocument } from "yaml";
import type { Document, YAMLSeq } from "yaml";
import { isNodeError } from "../lib/guards";

function formatYamlErrors(errors: readonly Error[]): string {
  const first = errors[0];
  if (!first) {
    return "Unknown YAML error";
  }
  const position =
    "linePos" in first ? (first as { linePos?: Array<{ line: number; col: number }> }).linePos?.[0] : undefined;
  return position ? `line ${position.line}, column ${position.col}: ${first.message}` : first.message;
}

interface LoadedConfig {
  document: Document.Parsed;
  targetPath: string;
  raw: string | null;
  providers: YAMLSeq;
}

export async function prepareConfigTarget(
  filePath: string,
  ignoreReadErrors: boolean,
): Promise<{ targetPath: string; raw: string | null }> {
  let targetPath = filePath;
  try {
    targetPath = await fs.realpath(filePath);
  } catch {
    targetPath = filePath;
  }

  await fs.mkdir(path.dirname(targetPath), { recursive: true, mode: 0o700 });

  let raw: string | null = null;
  try {
    raw = await fs.readFile(targetPath, "utf8");
  } catch (error) {
    if (!ignoreReadErrors && (!isNodeError(error) || error.code !== "ENOENT")) {
      throw error;
    }
  }

  return { targetPath, raw };
}

export async function loadConfig(filePath: string): Promise<LoadedConfig> {
  const { targetPath, raw } = await prepareConfigTarget(filePath, false);

  const document = parseDocument(raw ?? "providers: []\n", { keepSourceTokens: true });
  if (document.errors.length > 0) {
    throw new Error(`Failed to parse providers.yaml: ${formatYamlErrors(document.errors)}`);
  }

  let providers = document.get("providers");
  if (providers === null || providers === undefined) {
    const sequence = document.createNode([]);
    document.set("providers", sequence);
    providers = sequence;
  }
  if (!isSeq(providers)) {
    throw new Error("The providers field in providers.yaml is not an array");
  }

  return { document, targetPath, raw, providers };
}

async function ensureOriginalBackup(targetPath: string, raw: string | null): Promise<void> {
  const directory = path.dirname(targetPath);
  const base = path.basename(targetPath);
  const originalBackup = path.join(directory, `${base}.bak`);

  if (raw !== null) {
    try {
      await fs.access(originalBackup);
    } catch {
      await fs.copyFile(targetPath, originalBackup);
      await fs.chmod(originalBackup, 0o600).catch(() => undefined);
    }
  }
}

export async function writeConfig(document: Document.Parsed, targetPath: string, raw: string | null): Promise<void> {
  const output = document.toString({ indent: 2, lineWidth: 0 });
  const verification = parseDocument(output);
  if (verification.errors.length > 0) {
    throw new Error(`Pre-write validation failed: ${formatYamlErrors(verification.errors)}`);
  }

  await ensureOriginalBackup(targetPath, raw);

  const directory = path.dirname(targetPath);
  const tempPath = path.join(directory, `.providers-${process.pid}-${Date.now()}.tmp`);

  try {
    await fs.writeFile(tempPath, output, { mode: 0o600 });
    await fs.rename(tempPath, targetPath);
    await fs.chmod(targetPath, 0o600).catch(() => undefined);

    const written = await fs.readFile(targetPath, "utf8");
    const check = parseDocument(written);
    if (check.errors.length > 0) {
      throw new Error(`Post-write validation failed: ${formatYamlErrors(check.errors)}`);
    }
  } catch (error) {
    await fs.rm(tempPath, { force: true }).catch(() => undefined);
    if (raw !== null) {
      await fs.writeFile(targetPath, raw, { mode: 0o600 }).catch(() => undefined);
    } else {
      await fs.rm(targetPath, { force: true }).catch(() => undefined);
    }
    throw error;
  }
}

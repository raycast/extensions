import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Optional access to the `opencode` CLI. Raycast starts extensions with a minimal PATH, so common
 * install locations are searched too. Everything here must degrade gracefully when OpenCode isn't
 * installed.
 */

const COMMON_DIRS = [
  "/opt/homebrew/bin",
  "/usr/local/bin",
  path.join(os.homedir(), ".opencode", "bin"),
  path.join(os.homedir(), ".local", "bin"),
  path.join(os.homedir(), ".bun", "bin"),
  path.join(os.homedir(), ".npm-global", "bin"),
  "/usr/bin",
];

function isExecutable(file: string): boolean {
  try {
    fs.accessSync(file, fs.constants.X_OK);
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

/** Path of the opencode binary: the preference if set, else PATH, else common locations. */
export function findOpencode(preferred?: string, env: NodeJS.ProcessEnv = process.env): string | undefined {
  if (preferred?.trim()) {
    const p = preferred.trim().replace(/^~(?=\/)/, os.homedir());
    return isExecutable(p) ? p : undefined;
  }
  const dirs = [...(env.PATH ?? "").split(path.delimiter).filter(Boolean), ...COMMON_DIRS];
  for (const dir of dirs) {
    const candidate = path.join(dir, "opencode");
    if (isExecutable(candidate)) return candidate;
  }
  return undefined;
}

export function runOpencode(
  binary: string,
  args: string[],
  options: { cwd?: string; timeoutMs?: number } = {},
): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      binary,
      args,
      {
        cwd: options.cwd,
        timeout: options.timeoutMs ?? 30_000,
        maxBuffer: 10 * 1024 * 1024,
        env: { ...process.env, PATH: [path.dirname(binary), process.env.PATH].filter(Boolean).join(path.delimiter) },
      },
      (error, stdout, stderr) => {
        if (error) reject(new Error(stderr.trim() || error.message));
        else resolve(stdout);
      },
    );
  });
}

/** Parse `opencode models` output: one `provider/model` per line. */
export function parseModelList(output: string): string[] {
  return [
    ...new Set(
      output
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => /^[^\s/#]+\/[^\s#]+$/.test(line)),
    ),
  ];
}

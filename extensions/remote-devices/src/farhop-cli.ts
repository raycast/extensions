import { getPreferenceValues } from "@raycast/api";
import { spawn } from "node:child_process";
import { constants } from "node:fs";
import { access, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const cliTimeoutMs = 10_000;
const maxOutputBytes = 2_000_000;

class FarhopCliPathError extends Error {}

export type FarhopCliRunner = (command: string, stdin?: string) => Promise<string>;

let cachedCliPath: string | undefined;
let runnerOverride: FarhopCliRunner | undefined;

export function setFarhopCliRunnerForTests(runner: FarhopCliRunner | undefined): void {
  runnerOverride = runner;
  cachedCliPath = undefined;
}

function cliFileName(): string {
  return process.platform === "win32" ? "farhop-cli.exe" : "farhop-cli";
}

function candidateCliPaths(): string[] {
  const fileName = cliFileName();
  const candidates: string[] = [];
  for (const directory of (process.env.PATH ?? "").split(path.delimiter)) {
    if (!directory || !path.isAbsolute(directory)) continue;
    candidates.push(path.join(directory, fileName));
  }

  if (process.platform === "darwin") {
    candidates.push("/Applications/Farhop.app/Contents/MacOS/farhop-cli");
    candidates.push(path.join(os.homedir(), "Applications", "Farhop.app", "Contents", "MacOS", "farhop-cli"));
  } else if (process.platform === "win32") {
    const localAppData = process.env.LOCALAPPDATA?.trim();
    if (localAppData && path.isAbsolute(localAppData)) {
      candidates.push(path.join(localAppData, "Farhop", "farhop-cli.exe"));
    }
  }

  return [...new Set(candidates)];
}

async function isExecutableFile(filePath: string): Promise<boolean> {
  try {
    if (!(await stat(filePath)).isFile()) return false;
    await access(filePath, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export async function findFarhopCli(): Promise<string | undefined> {
  const preference = getPreferenceValues<Preferences>()?.farhopCliPath?.trim();
  const explicitPath = preference || process.env.FARHOP_CLI?.trim();
  if (explicitPath) {
    const setting = preference ? "Farhop CLI Path" : "FARHOP_CLI";
    if (!path.isAbsolute(explicitPath)) {
      throw new FarhopCliPathError(`${setting} must be an absolute path to farhop-cli.`);
    }
    if (!(await isExecutableFile(explicitPath))) {
      throw new FarhopCliPathError(
        `No executable was found at the configured ${setting}. Check the path and try again.`,
      );
    }
    return explicitPath;
  }

  if (cachedCliPath && (await isExecutableFile(cachedCliPath))) return cachedCliPath;
  cachedCliPath = undefined;
  for (const candidate of candidateCliPaths()) {
    if (await isExecutableFile(candidate)) {
      cachedCliPath = candidate;
      return candidate;
    }
  }
  return undefined;
}

export async function runFarhopCli(command: string, stdin?: string): Promise<string> {
  if (runnerOverride) return runnerOverride(command, stdin);

  const cliPath = await findFarhopCli();
  if (!cliPath) {
    throw new Error("Farhop CLI was not found.");
  }

  return await new Promise<string>((resolve, reject) => {
    const child = spawn(cliPath, [command], {
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    let stdout = "";
    let stderr = "";
    let settled = false;

    const finish = (error?: Error, output?: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve(output ?? "");
    };

    const timer = setTimeout(() => {
      child.kill();
      finish(new Error("Farhop CLI timed out."));
    }, cliTimeoutMs);

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
      if (stdout.length > maxOutputBytes) {
        child.kill();
        finish(new Error("Farhop CLI output was too large."));
      }
    });
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.on("error", (error) => finish(error));
    child.on("close", (code) => {
      if (code === 0) finish(undefined, stdout);
      else finish(new Error(stderr.trim() || `Farhop CLI exited with code ${code ?? "unknown"}.`));
    });

    child.stdin.on("error", (error: NodeJS.ErrnoException) => {
      if (error.code !== "EPIPE") finish(error);
    });
    child.stdin.end(stdin);
  });
}

export async function requireFarhopCli(): Promise<void> {
  const status = await readFarhopJson<{ ok?: boolean; capabilities?: string[] }>("ping").catch((error: unknown) => {
    if (error instanceof FarhopCliPathError) throw error;
    return null;
  });
  if (status?.ok !== true) {
    throw new Error(
      "Farhop CLI is unavailable. Install farhop-cli and set Farhop CLI Path in the extension preferences.",
    );
  }
  const capabilities = status.capabilities;
  if (
    !Array.isArray(capabilities) ||
    !["connect", "import-raycast-tolerant"].every((command) => capabilities.includes(command))
  ) {
    throw new Error("Farhop CLI is out of date. Rebuild it from Farhop's dev branch and update Farhop CLI Path.");
  }
}

export async function readFarhopJson<T>(command: string, stdin?: string): Promise<T> {
  const stdout = await runFarhopCli(command, stdin);
  try {
    return JSON.parse(stdout) as T;
  } catch {
    throw new Error("Farhop CLI returned invalid JSON.");
  }
}

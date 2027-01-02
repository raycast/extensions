import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, open, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export async function run(file: string, args: string[], env: NodeJS.ProcessEnv = process.env): Promise<string> {
  const { stdout } = await execFileAsync(file, args, { env, maxBuffer: 64 * 1024 * 1024 });
  return stdout;
}

export async function runToCompletion(file: string, args: string[], env: NodeJS.ProcessEnv): Promise<void> {
  const folder = await mkdtemp(join(tmpdir(), "raycast-auto-updates-log-"));
  const logPath = join(folder, "output.log");
  const log = await open(logPath, "w");
  try {
    const child = spawn(file, args, { env, detached: true, stdio: ["ignore", log.fd, log.fd] });
    const [exitCode] = (await once(child, "exit")) as [number | null];
    if (exitCode !== 0)
      throw new Error(lastError(await readFile(logPath, "utf8")) ?? `${file} exited with ${exitCode}`);
  } finally {
    await log.close();
    await rm(folder, { recursive: true, force: true });
  }
}

function lastError(output: string): string | undefined {
  const lines = output.trim().split("\n");
  const start = lines.findLastIndex((line) => line.startsWith("Error:"));
  return lines.slice(start === -1 ? -3 : start).join("\n") || undefined;
}

export async function macOSVersion(): Promise<string> {
  return (await run("/usr/bin/sw_vers", ["-productVersion"])).trim();
}

export async function fetchOk(url: string): Promise<Response> {
  const response = await fetch(url, {
    headers: { "User-Agent": "raycast-auto-updates", "Cache-Control": "no-cache" },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`${new URL(url).host} answered ${response.status}`);
  return response;
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error && "stderr" in error && typeof error.stderr === "string" && error.stderr.trim()) {
    return error.stderr.trim();
  }
  return error instanceof Error ? error.message : String(error);
}

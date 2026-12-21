import { execFile } from "node:child_process";
import { access } from "node:fs/promises";
import { constants } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);
export async function resolveBinary(custom?: string): Promise<string> {
  const configured = custom?.trim();
  const candidates = configured
    ? [
        configured.startsWith("~/")
          ? join(homedir(), configured.slice(2))
          : configured,
      ]
    : [
        "/opt/homebrew/bin/paneru",
        "/usr/local/bin/paneru",
        join(homedir(), ".cargo/bin/paneru"),
      ];
  for (const candidate of candidates) {
    if (!isAbsolute(candidate))
      throw new Error(
        "Set an absolute Paneru binary path in extension preferences.",
      );
    try {
      await access(candidate, constants.X_OK);
      return candidate;
    } catch {
      /* Try next installation. */
    }
  }
  throw new Error(
    "Paneru not found. Install Paneru or set its binary path in extension preferences.",
  );
}
export async function sendCommand(
  binary: string,
  args: readonly string[],
): Promise<void> {
  try {
    await exec(
      binary,
      args.length === 1 && args[0] === "restart"
        ? ["restart"]
        : ["send-cmd", ...args],
      {
        timeout: 5000,
        maxBuffer: 1024 * 1024,
      },
    );
  } catch (error) {
    const detail = error as Error & { stderr?: string; killed?: boolean };
    throw new Error(
      detail.killed
        ? "Paneru timed out. Check that its service is running."
        : `${detail.stderr?.trim() || detail.message}\nCheck that Paneru is running and supports this command.`,
    );
  }
}

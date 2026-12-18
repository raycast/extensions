import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

import { readOpencodeAuthToken } from "../agents/opencode-auth.ts";

const run = promisify(execFile);

export async function resolveCopilotToken(preference: string): Promise<string> {
  const token =
    preference.trim() ||
    readOpencodeAuthToken("github-copilot") ||
    process.env.GH_TOKEN?.trim() ||
    process.env.GITHUB_TOKEN?.trim();
  if (token) return token;
  // Raycast's PATH may omit Homebrew and the GitHub CLI bundled with Conductor.
  const gh =
    process.platform === "darwin"
      ? [
          "/opt/homebrew/bin/gh",
          "/usr/local/bin/gh",
          join(homedir(), ".local/bin/gh"),
          join(homedir(), "Library/Application Support/com.conductor.app/bin/gh"),
        ].find((path) => existsSync(path))
      : undefined;
  try {
    const { stdout } = await run(gh ?? "gh", ["auth", "token", "--hostname", "github.com"], { timeout: 3000 });
    return stdout.trim();
  } catch {
    return "";
  }
}

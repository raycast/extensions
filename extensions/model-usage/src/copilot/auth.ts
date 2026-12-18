import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { findCli } from "../agents/cli-paths.ts";
import { readOpencodeAuthToken } from "../agents/opencode-auth.ts";

const run = promisify(execFile);

export async function resolveCopilotToken(preference: string): Promise<string> {
  const token =
    preference.trim() ||
    readOpencodeAuthToken("github-copilot") ||
    process.env.GH_TOKEN?.trim() ||
    process.env.GITHUB_TOKEN?.trim();
  if (token) return token;
  const gh = findCli("gh") ?? (process.platform === "win32" ? undefined : "gh");
  if (!gh) return "";
  try {
    const { stdout } = await run(gh, ["auth", "token", "--hostname", "github.com"], {
      timeout: 3000,
      windowsHide: true,
    });
    return stdout.trim();
  } catch {
    return "";
  }
}

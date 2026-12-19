import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** One provider's entry in OpenCode's auth.json. API-key providers set `key`; GitHub Copilot sets `access`. */
interface StoredCredential {
  key?: string;
  access?: string;
  refresh?: string;
  expires?: number;
  type?: string;
}

function authFile(): string {
  const data = process.env.XDG_DATA_HOME?.trim() || join(homedir(), ".local", "share");
  return process.env.TEST_OPENCODE_AUTH_PATH || join(data, "opencode", "auth.json");
}

function tokenOf(credential: StoredCredential | undefined): string | null {
  const token = (credential?.key ?? credential?.access ?? "").trim();
  return token === "" ? null : token;
}

/**
 * The credential OpenCode keeps for `provider` (a top-level key of
 * ~/.local/share/opencode/auth.json such as "opencode-go", "openrouter" or "github-copilot"),
 * or null when there is none or the file can't be read.
 */
export function readOpencodeAuthToken(provider: string): string | null {
  try {
    const file = authFile();
    if (!existsSync(file)) return null;
    const credentials = JSON.parse(readFileSync(file, "utf-8")) as Record<string, StoredCredential | undefined>;
    return tokenOf(credentials[provider]);
  } catch {
    // Swallowed on purpose: a JSON parse error can quote the credential file.
    return null;
  }
}

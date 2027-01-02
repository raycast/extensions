import * as fs from "fs";
import * as os from "os";
import * as path from "path";

/** The Devin servers take the CLI sign-in token as an API key with this prefix. */
export const DEVIN_SESSION_TOKEN_PREFIX = "devin-session-token$";

/** `devin auth login` stores its token in `$XDG_DATA_HOME/devin/credentials.toml`. */
export function getDevinCredentialPaths(
  env: NodeJS.ProcessEnv = process.env,
  home = os.homedir(),
  platform = process.platform,
): string[] {
  const paths = platform === "win32" ? path.win32 : path.posix;
  const roots = [paths.join(home, ".local", "share")];
  if (platform === "win32") roots.unshift(env.APPDATA?.trim() || paths.join(home, "AppData", "Roaming"));
  const xdg = env.XDG_DATA_HOME?.trim();
  if (xdg) roots.unshift(xdg);
  return [...new Set(roots.map((root) => paths.join(root, "devin", "credentials.toml")))];
}

/**
 * Pulls the token out of credentials.toml. The file's key names aren't documented, so this takes
 * the first string value whose key mentions a token or key.
 */
export function parseDevinCredentials(text: string): string | null {
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*([A-Za-z0-9_.-]+)\s*=\s*(["'])(.*)\2\s*(?:#.*)?$/.exec(line);
    if (match && /token|key/i.test(match[1]) && match[3].trim()) return match[3].trim();
  }
  return null;
}

export function toDevinApiKey(token: string): string {
  const trimmed = token.trim();
  return trimmed.startsWith(DEVIN_SESSION_TOKEN_PREFIX) ? trimmed : `${DEVIN_SESSION_TOKEN_PREFIX}${trimmed}`;
}

/** Resolves the Devin token: the extension preference first, then the Devin CLI's credentials file. */
export function resolveDevinToken(preferenceToken: string): string | null {
  const preference = preferenceToken.trim();
  if (preference) return toDevinApiKey(preference);
  for (const file of getDevinCredentialPaths()) {
    try {
      const token = parseDevinCredentials(fs.readFileSync(file, "utf-8"));
      if (token) return toDevinApiKey(token);
    } catch {
      // Not signed in through this path.
    }
  }
  return null;
}

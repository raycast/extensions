import fs from "node:fs/promises";
import path from "node:path";
import type { Change, JsonObject, JsonPath } from "./config-file";
import { contractHome } from "./paths";

/**
 * Finds credentials written as plain text in a config, and moves them to private files referenced
 * with OpenCode's `{file:…}` substitution, so the config itself can be shared or committed.
 */

export interface SecretFinding {
  path: JsonPath;
  label: string;
  /** Masked preview, never the value. */
  preview: string;
}

const SECRET_KEY = /(api[_-]?key|secret|password|passwd|token|bearer|credential|private[_-]?key)/i;
const SECRET_HEADER = /^(authorization|x-api-key|api-key|proxy-authorization|cookie)$/i;
const SUBSTITUTION = /^\s*\{(env|file):[^}]+\}\s*$/;

/** True for strings that are already `{env:…}` / `{file:…}` references or empty. */
export function isReference(value: string): boolean {
  return value.trim() === "" || SUBSTITUTION.test(value);
}

export function maskSecret(value: string): string {
  if (value.length <= 8) return "•".repeat(value.length);
  return `${value.slice(0, 3)}${"•".repeat(Math.min(value.length - 6, 12))}${value.slice(-3)}`;
}

/** True for settings that usually hold credentials (API keys, tokens, auth headers). */
export function isSecretLocation(jsonPath: JsonPath): boolean {
  const key = String(jsonPath[jsonPath.length - 1]);
  const parent = String(jsonPath[jsonPath.length - 2] ?? "");
  if (SECRET_KEY.test(key)) return true;
  // Header and environment maps: the key names the header/variable.
  if (
    (parent === "headers" || parent === "environment" || parent === "env") &&
    (SECRET_HEADER.test(key) || SECRET_KEY.test(key))
  ) {
    return true;
  }
  return false;
}

export function findSecrets(data: unknown): SecretFinding[] {
  const findings: SecretFinding[] = [];
  const walk = (value: unknown, jsonPath: JsonPath) => {
    if (typeof value === "string") {
      if (jsonPath.length > 0 && isSecretLocation(jsonPath) && !isReference(value)) {
        findings.push({ path: jsonPath, label: jsonPath.join("."), preview: maskSecret(value) });
      }
      return;
    }
    if (Array.isArray(value)) value.forEach((item, i) => walk(item, [...jsonPath, i]));
    else if (value && typeof value === "object") {
      for (const [key, child] of Object.entries(value as JsonObject)) walk(child, [...jsonPath, key]);
    }
  };
  walk(data, []);
  return findings;
}

/** A readable file name for a secret, e.g. `providers.acme.settings.apiKey` → `acme-api-key`. */
export function secretFileName(jsonPath: JsonPath): string {
  const skip = new Set([
    "providers",
    "provider",
    "settings",
    "options",
    "mcp",
    "servers",
    "headers",
    "environment",
    "oauth",
  ]);
  const parts = jsonPath
    .map(String)
    .filter((p) => !skip.has(p))
    .map((p) =>
      p
        .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
        .replace(/[^a-zA-Z0-9]+/g, "-")
        .toLowerCase(),
    )
    .filter(Boolean);
  return parts.join("-").replace(/-+/g, "-").replace(/^-|-$/g, "") || "secret";
}

export interface SecretMove {
  /** File the value was written to. */
  file: string;
  /** Config change replacing the value with a reference. */
  change: Change;
}

/**
 * Write a secret to `<secretsDir>/<name>` (readable only by the user) and return the change that
 * replaces the plain value with `{file:…}`. An existing file with different content is never
 * overwritten: a numbered name is used instead.
 */
export async function moveSecretToFile(
  value: string,
  jsonPath: JsonPath,
  secretsDir: string,
  home?: string,
): Promise<SecretMove> {
  await fs.mkdir(secretsDir, { recursive: true, mode: 0o700 });
  const base = secretFileName(jsonPath);
  let file = path.join(secretsDir, base);
  for (let i = 2; ; i++) {
    const existing = await fs.readFile(file, "utf8").catch(() => undefined);
    if (existing === undefined || existing === value) break;
    file = path.join(secretsDir, `${base}-${i}`);
  }
  await fs.writeFile(file, value, { encoding: "utf8", mode: 0o600 });
  await fs.chmod(file, 0o600);
  return { file, change: { path: jsonPath, value: `{file:${contractHome(file, home)}}` } };
}

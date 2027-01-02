import { execFile } from "node:child_process";
import { accessSync, constants } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import type { AliasChange, AliasList, CliEnvelope, Overview, WriteToResult } from "./types.ts";

const execFileAsync = promisify(execFile);

export const INSTALL_COMMAND = "brew install yosofbadr/tap/mail-alias";
export const LOGIN_COMMAND = "mail-alias login";
export const DASHBOARD_URL = "https://app.simplelogin.io/dashboard/";
export const API_KEY_URL = "https://app.simplelogin.io/dashboard/api_key";
export const REPO_URL = "https://github.com/yosofbadr/mail-alias-cli";

const AUTH_ERROR_CODES = new Set(["no_key", "key_rejected", "key_unavailable"]);
const LOCAL_PART_PATTERN = /^[a-z0-9_-]+(\.[a-z0-9_-]+)*$/;
const MAX_LOCAL_PART = 40;

export class NotInstalledError extends Error {
  constructor() {
    super(`mail-alias CLI is not installed. Run: ${INSTALL_COMMAND}`);
    this.name = "NotInstalledError";
  }
}

export class CliError extends Error {
  readonly code: string;
  readonly next: string;
  readonly warnings: string[];

  constructor(code: string, message: string, next = "", warnings: string[] = []) {
    super(message);
    this.name = "CliError";
    this.code = code;
    this.next = next;
    this.warnings = warnings;
  }
}

export class AuthError extends CliError {
  constructor(code: string, message: string, next = "", warnings: string[] = []) {
    super(code, message, next, warnings);
    this.name = "AuthError";
  }
}

export type AliasStateFilter = "all" | "on" | "off";

export interface ListAliasesOptions {
  query?: string;
  domain?: string;
  mailbox?: string;
  state?: AliasStateFilter;
}

export interface CreateAliasInput {
  address: string;
  note?: string;
  name?: string;
  mailboxes?: string[];
}

export interface ParsedResult<T> {
  data: T;
  warnings: string[];
}

export interface ErrorDescription {
  kind: "not_installed" | "auth" | "cli" | "unknown";
  title: string;
  message: string;
  code?: string;
  next?: string;
}

export function candidateBinaryPaths(home = homedir(), pathEnv = process.env.PATH ?? ""): string[] {
  const candidates = [
    "/opt/homebrew/bin/mail-alias",
    "/usr/local/bin/mail-alias",
    join(home, ".local", "bin", "mail-alias"),
  ];
  for (const dir of pathEnv.split(delimiter)) {
    const trimmed = dir.trim();
    if (trimmed) {
      candidates.push(join(trimmed, "mail-alias"));
    }
  }
  return Array.from(new Set(candidates));
}

function isExecutable(filePath: string): boolean {
  try {
    accessSync(filePath, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export function resolveBinary(
  checkExecutable: (filePath: string) => boolean = isExecutable,
  home = homedir(),
  pathEnv = process.env.PATH ?? "",
): string {
  for (const candidate of candidateBinaryPaths(home, pathEnv)) {
    if (checkExecutable(candidate)) {
      return candidate;
    }
  }
  throw new NotInstalledError();
}

export function buildListArgs(options: ListAliasesOptions = {}): string[] {
  const args = ["list"];
  if (options.state === "on") {
    args.push("--on");
  } else if (options.state === "off") {
    args.push("--off");
  }
  if (options.domain?.trim()) {
    args.push("--domain", options.domain.trim());
  }
  if (options.mailbox?.trim()) {
    args.push("--mailbox", options.mailbox.trim());
  }
  args.push("--json");
  if (options.query?.trim()) {
    args.push("--", options.query.trim());
  }
  return args;
}

export function buildOverviewArgs(): string[] {
  return ["overview", "--json"];
}

export function buildToggleArgs(address: string, enabled: boolean): string[] {
  return [enabled ? "on" : "off", "--json", "--", address.trim()];
}

export function buildCreateArgs(input: CreateAliasInput): string[] {
  const args = ["create"];
  if (input.note && input.note.trim().length > 0) {
    args.push("--note", input.note.trim());
  }
  if (input.name && input.name.trim().length > 0) {
    args.push("--name", input.name.trim());
  }
  for (const mailbox of input.mailboxes ?? []) {
    const trimmed = mailbox.trim();
    if (trimmed) {
      args.push("--mailbox", trimmed);
    }
  }
  args.push("--json", "--", input.address.trim());
  return args;
}

export function buildWriteToArgs(alias: string, recipient: string): string[] {
  return ["write-to", "--json", "--", alias.trim(), recipient.trim()];
}

export function parseEnvelope<T>(stdout: string, stderr = ""): ParsedResult<T> {
  const trimmed = stdout.trim();
  if (!trimmed) {
    const detail = stderr.trim() || "mail-alias returned empty output";
    throw new CliError("internal", detail);
  }
  let parsed: CliEnvelope<T>;
  try {
    parsed = JSON.parse(trimmed) as CliEnvelope<T>;
  } catch {
    throw new CliError("internal", "mail-alias returned unreadable JSON output");
  }
  if (typeof parsed !== "object" || parsed === null || typeof parsed.ok !== "boolean") {
    throw new CliError("internal", "mail-alias returned an unexpected response shape");
  }
  const warnings = Array.isArray(parsed.warnings)
    ? parsed.warnings.filter((item): item is string => typeof item === "string")
    : [];
  if (!parsed.ok) {
    const code = parsed.error?.code ?? "internal";
    const message = parsed.error?.message ?? "mail-alias failed";
    const next = parsed.error?.next ?? "";
    if (AUTH_ERROR_CODES.has(code)) {
      throw new AuthError(code, message, next, warnings);
    }
    throw new CliError(code, message, next, warnings);
  }
  if (parsed.data === null || parsed.data === undefined) {
    throw new CliError("internal", "mail-alias succeeded without returning data");
  }
  return { data: parsed.data, warnings };
}

export function validateLocalPart(raw: string): string | undefined {
  const local = raw.trim().toLowerCase();
  if (!local) {
    return "Enter an alias prefix before the @.";
  }
  if (local.includes("@")) {
    return "Enter only the part before @ (choose the domain above).";
  }
  if (local.length > MAX_LOCAL_PART || !LOCAL_PART_PATTERN.test(local)) {
    return "Use up to 40 letters, digits, dots, dashes, and underscores.";
  }
  return undefined;
}

export function composeAddress(localPart: string, domain: string): string {
  return `${localPart.trim().toLowerCase()}@${domain.trim().toLowerCase().replace(/^@/, "")}`;
}

export function validateRecipient(raw: string): string | undefined {
  const value = raw.trim();
  if (!value) {
    return "Enter a recipient email address.";
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    return "Enter a valid email address, such as support@example.net.";
  }
  return undefined;
}

export function describeError(error: unknown): ErrorDescription {
  if (error instanceof NotInstalledError) {
    return {
      kind: "not_installed",
      title: "mail-alias CLI Not Installed",
      message: `Install it with Homebrew: ${INSTALL_COMMAND}`,
    };
  }
  if (error instanceof AuthError) {
    if (error.code === "no_key") {
      return {
        kind: "auth",
        code: error.code,
        title: "SimpleLogin API Key Missing",
        message: `Run \`${LOGIN_COMMAND}\` in a terminal to store your API key in Keychain.`,
        next: error.next,
      };
    }
    if (error.code === "key_rejected") {
      return {
        kind: "auth",
        code: error.code,
        title: "SimpleLogin Rejected API Key",
        message: error.next || `Run \`${LOGIN_COMMAND}\` in a terminal with a valid API key.`,
        next: error.next,
      };
    }
    return {
      kind: "auth",
      code: error.code,
      title: "API Key Unavailable",
      message: error.next ? `${error.message}. ${error.next}` : error.message,
      next: error.next,
    };
  }
  if (error instanceof CliError) {
    return {
      kind: "cli",
      code: error.code,
      title: "SimpleLogin Error",
      message: error.next ? `${error.message}. ${error.next}` : error.message,
      next: error.next,
    };
  }
  return {
    kind: "unknown",
    title: "Something Went Wrong",
    message: error instanceof Error ? error.message : String(error),
  };
}

export async function runMailAlias<T>(args: string[]): Promise<ParsedResult<T>> {
  const binary = resolveBinary();
  try {
    const { stdout, stderr } = await execFileAsync(binary, args, {
      maxBuffer: 10 * 1024 * 1024,
      env: process.env,
    });
    return parseEnvelope<T>(stdout, stderr);
  } catch (error) {
    const err = error as NodeJS.ErrnoException & { stdout?: string; stderr?: string };
    if (err.code === "ENOENT") {
      throw new NotInstalledError();
    }
    // Non-zero exit codes from `mail-alias --json` still write the JSON error envelope to stdout.
    if (typeof err.stdout === "string" && err.stdout.trim().length > 0) {
      return parseEnvelope<T>(err.stdout, err.stderr ?? "");
    }
    throw new CliError("internal", err.stderr?.trim() || err.message || "Failed to run mail-alias");
  }
}

export function listAliases(options: ListAliasesOptions = {}): Promise<ParsedResult<AliasList>> {
  return runMailAlias<AliasList>(buildListArgs(options));
}

export function getOverview(): Promise<ParsedResult<Overview>> {
  return runMailAlias<Overview>(buildOverviewArgs());
}

export function toggleAlias(address: string, enabled: boolean): Promise<ParsedResult<AliasChange>> {
  return runMailAlias<AliasChange>(buildToggleArgs(address, enabled));
}

export function createAlias(input: CreateAliasInput): Promise<ParsedResult<AliasChange>> {
  return runMailAlias<AliasChange>(buildCreateArgs(input));
}

export function writeToAlias(alias: string, recipient: string): Promise<ParsedResult<WriteToResult>> {
  return runMailAlias<WriteToResult>(buildWriteToArgs(alias, recipient));
}

import { execFile } from "node:child_process";
import { existsSync, realpathSync, statSync } from "node:fs";
import { readFile, unlink } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { logger } from "@chrismessina/raycast-logger";
import { getPreferenceValues } from "@raycast/api";

const execFileAsync = promisify(execFile);
const log = logger.child("[yc]");

// Capture `yc … --json` via a temp FILE rather than a stdout pipe. `yc` exits
// before its stdout pipe fully drains, so a piped capture (execFile/useExec)
// receives only what cleared the OS pipe buffer — truncating large payloads at
// 64KB/128KB boundaries (a 141KB result arrived cut to 65479/131003 bytes,
// breaking JSON.parse). Redirecting to a file lets the OS complete the write
// regardless of the child's flush timing; we then read the whole file.
//
// The redirect needs a shell, so we use `sh -c` with the binary, args, and temp
// path passed as POSITIONAL parameters ($0/$1/$2/…) — never interpolated into
// the command string — so a query containing shell metacharacters can't inject.
async function runYcToFile(binary: string, args: string[]): Promise<{ stdout: string; stderr: string }> {
  const tmp = join(tmpdir(), `yc-${process.pid}-${Date.now()}-${Math.round(Math.random() * 1e9)}.json`);
  // $0 = binary, $1..$n = args, last positional = temp path. Braced, because
  // sh reads an unbraced "$10" as "$1" followed by "0".
  const script = `"$0" ${args.map((_, i) => `"\${${i + 1}}"`).join(" ")} > "\${${args.length + 1}}"`;
  try {
    const { stderr } = await execFileAsync("/bin/sh", ["-c", script, binary, ...args, tmp], {
      timeout: 60_000,
      maxBuffer: 1024 * 1024,
    });
    const stdout = await readFile(tmp, "utf8");
    return { stdout, stderr };
  } catch (raw) {
    // Because stdout is redirected to the file, a non-zero exit leaves the
    // child's diagnostic in the temp file, NOT on err.stdout (which is empty).
    // Read it back and attach it so runYc can still classify update-required /
    // not-authed / 429 — otherwise every CLI error degrades to a generic shell
    // failure. Then rethrow for runYc's catch to handle.
    const err = raw as ExecError;
    if (!err.stdout) {
      err.stdout = await readFile(tmp, "utf8").catch(() => "");
    }
    throw err;
  } finally {
    await unlink(tmp).catch(() => {});
  }
}

// Versions named in the CLI's version-gate message, shown on the update screen.
export type VersionGate = { current?: string; minimum?: string };

export type YcResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      kind: "missing-cli" | "not-authed" | "error";
      message: string;
      // Set on a 429; retryAfter is the server's requested wait in seconds.
      rateLimited?: boolean;
      retryAfter?: number;
    }
  | {
      ok: false;
      kind: "update-required";
      message: string;
      gate: VersionGate;
    };

export type YcFailure = Exclude<YcResult<never>, { ok: true }>;

const BINARY_NAMES = ["yc", "ycp"];
const HARDCODED_FALLBACKS = [join(homedir(), ".local/bin"), "/opt/homebrew/bin", "/usr/local/bin"];

let cachedPath: string | null = null;

function findBinaryIn(dirs: string[]): string | null {
  for (const dir of dirs) {
    for (const name of BINARY_NAMES) {
      const candidate = join(dir, name);
      if (existsSync(candidate)) return candidate;
    }
  }
  return null;
}

export function resolveYcPath(): string | null {
  if (cachedPath) return cachedPath;

  const prefs = getPreferenceValues<Preferences>();
  const fromPref = prefs.ycPath?.trim();
  if (fromPref && existsSync(fromPref)) {
    cachedPath = fromPref;
    return cachedPath;
  }

  const pathDirs = (process.env.PATH ?? "").split(":").filter(Boolean);
  cachedPath = findBinaryIn([...pathDirs, ...HARDCODED_FALLBACKS]);
  return cachedPath;
}

const NOT_AUTHED_SENTINELS = [
  "not logged in",
  "yc login",
  "please log in",
  "unauthorized",
  "401",
  "token expired",
  "session expired",
  "token has expired",
];

export function isUnauthedMessage(message: string): boolean {
  const haystack = message.toLowerCase();
  return NOT_AUTHED_SENTINELS.some((s) => haystack.includes(s));
}

// Sentinels for the CLI's version-gate refusal, e.g.:
//   This version of the YC CLI is no longer supported.
//   Run `yc update` to continue.
//   Current version: 0.0.8
//   Minimum required version: 0.0.14
const UPDATE_REQUIRED_SENTINELS = ["no longer supported", "yc update", "minimum required version"];

export function isUpdateRequiredMessage(message: string): boolean {
  const haystack = message.toLowerCase();
  return UPDATE_REQUIRED_SENTINELS.some((s) => haystack.includes(s));
}

// Matches on the labels, not exact phrasing or line order.
export function parseVersionGate(message: string): VersionGate {
  const clean = stripAnsi(message);
  const current = clean.match(/current version:\s*([0-9][0-9.]*)/i)?.[1];
  const minimum = clean.match(/minimum required version:\s*([0-9][0-9.]*)/i)?.[1];
  return { current, minimum };
}

// `yc` writes raw ANSI control sequences into its human-readable output (the
// `\x1b[K` erase-to-end-of-line rendered as "Ø[K" in the error view). Built
// from \x escapes so no raw control bytes live in the source.
const ANSI_PATTERN = new RegExp(
  [
    "\\x1b\\[[0-?]*[ -/]*[@-~]", // CSI
    "\\x1b\\][^\\x07\\x1b]*(?:\\x07|\\x1b\\\\)", // OSC … BEL | ST
    "\\x1b[@-Z\\\\-_]", // other two-byte ESC sequences
    "[\\x00-\\x08\\x0b\\x0c\\x0e-\\x1f\\x7f]", // stray C0 controls (keep \t \n \r)
  ].join("|"),
  "g",
);

export function stripAnsi(s: string): string {
  return s.replace(ANSI_PATTERN, "");
}

export class NotAuthedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotAuthedError";
  }
}

export class UpdateRequiredError extends Error {
  readonly gate: VersionGate;
  constructor(message: string) {
    super(message);
    this.name = "UpdateRequiredError";
    this.gate = parseVersionGate(message);
  }
}

export function truncate(s: string, max: number): string {
  if (s.length <= max) return s;
  return s.slice(0, max - 1).trimEnd() + "…";
}

// Recover a JSON payload from a string that may be prefixed with non-JSON
// chatter (e.g. `yc`'s "Token expired, refreshing…" line printed before the
// real payload). Tries each `{`/`[` position in turn and returns the first
// balanced slice that actually JSON-parses — so a bracketed chatter token like
// "[notice]" before the real payload is skipped rather than latched onto.
function tryParseEmbeddedJson<T>(s: string): { value: T } | null {
  const end = s.trimEnd().length;
  const bracket = /[[{]/g;
  let m: RegExpExecArray | null;
  while ((m = bracket.exec(s)) !== null) {
    const slice = balancedSlice(s, m.index);
    if (slice) {
      // Only accept a recovered slice that reaches the END of the input. This
      // recovery exists for leading chatter before an otherwise-complete JSON
      // document (e.g. a "Token expired, refreshing…" notice line) — the real
      // payload runs to EOF. A balanced slice that closes well before the end
      // is an inner fragment of a TRUNCATED/corrupt document; "recovering" it
      // would silently yield garbage (e.g. items:0), which is worse than
      // failing. So reject anything that doesn't consume the tail.
      if (m.index + slice.length >= end) {
        try {
          return { value: JSON.parse(slice) as T };
        } catch {
          // not valid JSON — keep scanning from the next bracket
        }
      }
    }
  }
  return null;
}

// Return the substring from `start` (a `{` or `[`) through its matching close,
// honoring strings/escapes, or null if never balanced.
function balancedSlice(s: string, start: number): string | null {
  const open = s[start];
  const close = open === "{" ? "}" : "]";
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < s.length; i++) {
    const ch = s[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === open) depth++;
    else if (ch === close) {
      depth--;
      if (depth === 0) return s.slice(start, i + 1);
    }
  }
  return null;
}

// Sentinel phrases ("401", "yc login") are only matched against output that
// is not a JSON data payload.
export function looksLikeJson(s: string): boolean {
  const t = s.trim();
  if (!(t.startsWith("{") || t.startsWith("["))) return false;
  try {
    JSON.parse(t);
    return true;
  } catch {
    return tryParseEmbeddedJson(t) !== null;
  }
}

// The version gate is checked before auth: its text also names a command and
// is the more specific signal.
function classifyPlainText(sentinelText: string, message: string): UpdateRequiredError | NotAuthedError | null {
  if (isUpdateRequiredMessage(sentinelText)) {
    return new UpdateRequiredError(message);
  }
  if (isUnauthedMessage(sentinelText)) {
    return new NotAuthedError(message);
  }
  return null;
}

export function parseYcJson<T>(stdout: string): T {
  if (!stdout || !stdout.trim()) {
    throw new Error("yc returned empty output");
  }

  // Parse first. Successful `yc --json` output is always valid JSON, so a clean
  // parse means success regardless of content — a search result whose body
  // happens to contain "yc login" must NOT be misread as an auth error.
  try {
    return JSON.parse(stdout) as T;
  } catch (e) {
    // Not pure JSON. It may be JSON with leading chatter (auto-refresh notice),
    // or a plain-text error. Try to recover an embedded JSON payload.
    log.debug("Direct JSON.parse failed; attempting recovery", {
      length: stdout.length,
      head: stdout.slice(0, 60),
      tail: stdout.slice(-60),
      error: e instanceof Error ? e.message : String(e),
    });
    const recovered = tryParseEmbeddedJson<T>(stdout);
    if (recovered) {
      log.debug("Recovered embedded JSON payload");
      return recovered.value;
    }
  }

  // No JSON recoverable: it's a plain-text message. Sentinel-matching is safe
  // now because we know this is not a data payload.
  const clean = truncate(stripAnsi(stdout).trim(), 500);
  log.warn("yc output not parseable as JSON", {
    length: stdout.length,
    preview: clean.slice(0, 120),
  });
  throw classifyPlainText(clean, clean) ?? new Error(`Failed to parse yc output: ${clean}`);
}

// Since yc 0.0.32, a failing `--json` command prints a structured error on
// stderr instead of prose, e.g.
//   {"error":"insufficient_scope","message":"…","status":403,"required_scope":"safes:read"}
//   {"error":"yc_founder_required","message":"…","status":403}
//   {"message":"Unknown or unavailable action: …","status":422}
// and, per `yc tools --help`, a 429 adds retry_after / rate_limited.
type StructuredError = {
  error?: string;
  message: string;
  status?: number;
  retry_after?: number;
  rate_limited?: boolean;
};

// Accepts the object alone, or after leading chatter (e.g. a token-refresh
// notice), via the same end-anchored recovery parseYcJson uses.
function parseStructuredError(s: string): StructuredError | null {
  const t = s.trim();
  if (!t.endsWith("}")) return null;
  let v: Partial<StructuredError> | undefined;
  try {
    v = JSON.parse(t) as Partial<StructuredError>;
  } catch {
    v = tryParseEmbeddedJson<Partial<StructuredError>>(t)?.value;
  }
  return v && typeof v === "object" && typeof v.message === "string" ? (v as StructuredError) : null;
}

const RATE_LIMIT_MESSAGE =
  "YC CLI rate limit reached. Wait a moment and try again. (The server limits rapid requests.)";

function classifyStructuredError(e: StructuredError): YcResult<never> {
  const message = truncate(stripAnsi(e.message).trim(), 500);
  if (e.status === 429 || e.rate_limited) {
    const retryAfter = typeof e.retry_after === "number" && e.retry_after > 0 ? e.retry_after : undefined;
    return {
      ok: false,
      kind: "error",
      message: retryAfter ? `YC CLI rate limit reached. Try again in ${retryAfter}s.` : RATE_LIMIT_MESSAGE,
      rateLimited: true,
      retryAfter,
    };
  }
  // A missing OAuth scope is fixed by logging in again, which grants it.
  if (e.status === 401 || e.error === "insufficient_scope") {
    return { ok: false, kind: "not-authed", message };
  }
  const classified = classifyPlainText(message, message);
  if (classified instanceof UpdateRequiredError) {
    return { ok: false, kind: "update-required", message, gate: classified.gate };
  }
  if (classified instanceof NotAuthedError) {
    return { ok: false, kind: "not-authed", message };
  }
  return { ok: false, kind: "error", message };
}

// Debug-log view of a parsed payload, as one string capped at
// PAYLOAD_LOG_CHARS. With the Strict Redaction preference on, emails are
// masked here too: the logger's own pass skips emails inside URLs (e.g. a
// "/u/alice@example.com" path in a post body). Off by default, because
// email-shaped text isn't always personal data (Mastodon handles).
const PAYLOAD_LOG_CHARS = 4000;
const EMAIL = /([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;
export function summarizePayload(data: unknown, strictRedaction: boolean): string {
  const raw = JSON.stringify(data) ?? "";
  const json = strictRedaction ? raw.replace(EMAIL, "$1***@$2") : raw;
  return json.length <= PAYLOAD_LOG_CHARS
    ? json
    : `${json.slice(0, PAYLOAD_LOG_CHARS)}… (${json.length.toLocaleString()} chars)`;
}

type ExecError = Error & {
  stdout?: string;
  stderr?: string;
  code?: string | number;
};

// Identical calls already running share one process for their whole life:
// Raycast's development mode runs effects twice, and two identical searches in
// the same second are enough to trip yc's rate limit (observed: the second
// "Product Hunt" search returned 429 while the first succeeded).
//
// A call only joins one made under the same CLI state, so a search after a
// login, logout, or `yc update` always runs fresh. The state is a fingerprint
// of file metadata, never contents: ~/.yc/credentials.json (written by login
// and token refresh, removed by logout) and the yc binary (replaced by
// `yc update`).
const inFlight = new Map<string, Promise<YcResult<unknown>>>();

// A 429 asking for a short wait is waited out once, silently, before the
// failure reaches a view. Longer waits surface as errors immediately.
const MAX_AUTO_RETRY_SECONDS = 10;
export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const CREDENTIALS_PATH = join(homedir(), ".yc", "credentials.json");

export type CliState = { credentials: string; binary: string };

export const sameCliState = (a: CliState | undefined, b: CliState | undefined) =>
  !!a && !!b && a.credentials === b.credentials && a.binary === b.binary;

// The login in force: "none" when logged out, undefined when it can't be read.
export function loginFingerprint(): string | undefined {
  try {
    const st = statSync(CREDENTIALS_PATH);
    return `${st.mtimeMs}:${st.size}`;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT" ? "none" : undefined;
  }
}

// The login and CLI a call runs under. undefined when the state can't be read:
// that call neither shares nor retries.
export function cliState(): CliState | undefined {
  try {
    const credentials = loginFingerprint();
    if (credentials === undefined) return undefined;
    const path = resolveYcPath();
    const real = path ? realpathSync(path) : undefined;
    return { credentials, binary: real ? `${real}:${statSync(real).mtimeMs}` : "none" };
  } catch {
    return undefined;
  }
}

// `retry: false` leaves a 429 to the caller, for callers that run their own
// longer wait (the CSV export).
export function runYc<T>(args: string[], { retry = true }: { retry?: boolean } = {}): Promise<YcResult<T>> {
  const state = cliState();
  if (state === undefined) return runYcOnce<T>(args);

  const key = JSON.stringify([state.credentials, state.binary, retry, args]);
  const running = inFlight.get(key);
  if (running) {
    log.debug("runYc joined an identical call already running", { args });
    return running as Promise<YcResult<T>>;
  }
  const call = (async (): Promise<YcResult<T>> => {
    const first = await runYcOnce<T>(args);
    const wait = retry && !first.ok && first.kind === "error" ? first.retryAfter : undefined;
    if (wait === undefined || wait > MAX_AUTO_RETRY_SECONDS) return first;
    log.info("Rate limited; retrying once", { args, seconds: wait });
    await sleep(wait * 1000);
    // Everyone sharing this call expects the state it started under. If the
    // login or CLI changed during the wait, return the 429 rather than a result
    // from another account; the next call runs fresh under the new state.
    if (!sameCliState(cliState(), state)) {
      log.info("CLI state changed during the rate-limit wait; not retrying", { args });
      return first;
    }
    return runYcOnce<T>(args);
  })().finally(() => {
    if (inFlight.get(key) === call) inFlight.delete(key);
  });
  inFlight.set(key, call as Promise<YcResult<unknown>>);
  return call;
}

async function runYcOnce<T>(args: string[]): Promise<YcResult<T>> {
  const binary = resolveYcPath();
  if (!binary) {
    return {
      ok: false,
      kind: "missing-cli",
      message: "YC CLI not found on this system.",
    };
  }

  log.debug("runYc", { args });
  try {
    const { stdout } = await runYcToFile(binary, args);
    const data = parseYcJson<T>(stdout);
    const prefs = getPreferenceValues<Preferences>();
    if (prefs.verboseLogging) {
      log.debug("runYc result", {
        args,
        bytes: stdout.length,
        payload: summarizePayload(data, !!prefs.strictRedaction),
      });
    }
    return { ok: true, data };
  } catch (raw) {
    const err = raw as ExecError;
    const stderr = stripAnsi(err.stderr ?? "");
    const stdout = stripAnsi(err.stdout ?? "");

    // Binary missing: ENOENT (direct spawn), or `sh` reporting it now that we
    // run via sh -c: exit 127, stderr "<binary>: <binary>: No such file or
    // directory". The text match is anchored to the binary's path so a yc
    // error that merely says "not found" (e.g. a 404) isn't read as missing.
    const shellMissing = stderr.includes(`${binary}:`) && /not found|no such file/i.test(stderr);
    if (err.code === "ENOENT" || err.code === 127 || shellMissing) {
      cachedPath = null;
      return { ok: false, kind: "missing-cli", message: "YC CLI not found." };
    }

    // Structured error (yc ≥ 0.0.32 under --json). Checked before the prose
    // ladder below, which skips JSON-looking output by design.
    const structured = parseStructuredError(stderr) ?? parseStructuredError(stdout);
    if (structured) {
      log.debug("yc structured error", { args, error: structured.error, status: structured.status });
      return classifyStructuredError(structured);
    }

    // Only sentinel-match output that is not a JSON data payload, so a result
    // body that merely mentions "401" or "yc login" isn't misread.
    const plainText = [stderr, stdout].filter((s) => s && !looksLikeJson(s)).join(" ");
    const message = truncate(stderr || stdout || stripAnsi(err.message ?? "") || "Unknown error", 500);

    if (/\b429\b|rate limit/i.test(plainText)) {
      return { ok: false, kind: "error", message: RATE_LIMIT_MESSAGE, rateLimited: true };
    }

    const classified =
      raw instanceof NotAuthedError || raw instanceof UpdateRequiredError ? raw : classifyPlainText(plainText, message);

    if (classified instanceof UpdateRequiredError) {
      return {
        ok: false,
        kind: "update-required",
        message,
        gate: classified.gate,
      };
    }
    if (classified instanceof NotAuthedError) {
      return { ok: false, kind: "not-authed", message };
    }
    return { ok: false, kind: "error", message };
  }
}

export const INSTALL_COMMAND = "curl -fsSL https://bookface.ycombinator.com/cli/install.sh | bash";
export const LOGIN_COMMAND = "yc login";
export const UPDATE_COMMAND = "yc update";

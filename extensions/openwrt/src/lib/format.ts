import { Color, type Keyboard } from "@raycast/api";
import type { IwinfoAssocEntry, WifiBand } from "./types";

/** Creates a cross-platform Raycast shortcut using Cmd on macOS and Ctrl on Windows. */
export function modShortcut(extraModifiers: ("shift" | "alt")[], key: Keyboard.KeyEquivalent): Keyboard.Shortcut {
  const macModifiers: Keyboard.KeyModifier[] = [
    "cmd",
    ...extraModifiers.map((mod): Keyboard.KeyModifier => (mod === "alt" ? "opt" : mod)),
  ];
  const winModifiers: Keyboard.KeyModifier[] = ["ctrl", ...extraModifiers];

  return {
    macOS: { modifiers: macModifiers, key },
    Windows: { modifiers: winModifiers, key },
  };
}

function formatByteValue(value: number, unitIndex: number): string {
  return unitIndex === 0 ? `${Math.round(value)}` : value >= 10 ? value.toFixed(1) : value.toFixed(2);
}

/** Formats a byte count into a human-readable string. */
export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) {
    return "Unknown";
  }
  if (bytes === 0) {
    return "0 B";
  }

  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }

  let formatted = formatByteValue(value, unitIndex);
  while (Number(formatted) >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
    formatted = formatByteValue(value, unitIndex);
  }

  return `${formatted} ${units[unitIndex]}`;
}

/** Formats a duration in seconds into compact human-readable segments. */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return "Unknown";
  }

  const total = Math.floor(seconds);
  if (total < 60) {
    return `${total}s`;
  }

  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;

  if (days > 0) {
    return `${days}d ${hours}h ${minutes}m`;
  }
  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  return `${minutes}m ${secs}s`;
}

/** Formats Linux fixed-point sysinfo load average values (scaled by 65536). */
export function formatLoadAverage(load: [number, number, number] | undefined): string {
  if (!Array.isArray(load) || load.length !== 3 || !load.every((v) => Number.isFinite(v))) {
    return "Unknown";
  }
  return load.map((v) => (v / 65536).toFixed(2)).join(", ");
}

/** Formats a percentage ratio cleanly. */
export function formatPercent(part: number, total: number): string {
  if (!Number.isFinite(part) || !Number.isFinite(total) || total <= 0) {
    return "0%";
  }
  const clampedPart = Math.max(0, part);
  return `${Math.round((clampedPart / total) * 100)}%`;
}

/** Formats an iwinfo bitrate (kbps) into Mbps. */
export function formatBitrateKbps(kbps: number | null | undefined): string {
  if (kbps === null || kbps === undefined || !Number.isFinite(kbps) || kbps <= 0) {
    return "Unknown";
  }
  const mbps = kbps / 1000;
  return mbps >= 100 ? `${Math.round(mbps)} Mbps` : `${mbps.toFixed(1)} Mbps`;
}

/** Maps a wireless frequency in MHz to a Wi-Fi band label. */
export function formatFrequencyBand(freqMhz: number | null | undefined): WifiBand {
  if (!freqMhz || !Number.isFinite(freqMhz)) {
    return "Unknown";
  }
  if (freqMhz >= 2400 && freqMhz <= 2500) {
    return "2.4 GHz";
  }
  if (freqMhz >= 5000 && freqMhz <= 5900) {
    return "5 GHz";
  }
  if (freqMhz > 5900 && freqMhz <= 7125) {
    return "6 GHz";
  }
  return "Unknown";
}

/** Derives the highest negotiated Wi-Fi generation from an iwinfo association entry. */
export function formatWifiStandard(entry: IwinfoAssocEntry): string | null {
  if (entry.tx?.eht || entry.rx?.eht) {
    return "Wi-Fi 7";
  }
  if (entry.tx?.he || entry.rx?.he) {
    return "Wi-Fi 6";
  }
  if (entry.tx?.vht || entry.rx?.vht) {
    return "Wi-Fi 5";
  }
  if (entry.tx?.ht || entry.rx?.ht) {
    return "Wi-Fi 4";
  }
  return null;
}

/** Classifies Wi-Fi RSSI (dBm) into a human label and Raycast tag color. */
export function getSignalMeta(signalDbm: number | null | undefined): {
  label: string;
  color: Color;
} {
  if (signalDbm === null || signalDbm === undefined || !Number.isFinite(signalDbm) || signalDbm >= 0) {
    return { label: "Unknown", color: Color.SecondaryText };
  }
  if (signalDbm >= -55) {
    return { label: "Excellent", color: Color.Green };
  }
  if (signalDbm >= -67) {
    return { label: "Good", color: Color.Blue };
  }
  if (signalDbm >= -75) {
    return { label: "Fair", color: Color.Yellow };
  }
  if (signalDbm >= -82) {
    return { label: "Weak", color: Color.Orange };
  }
  return { label: "Poor", color: Color.Red };
}

/** Wraps content in a fenced Markdown block safe against inner backtick runs. */
export function buildSafeCodeBlock(content: string, language = ""): string {
  const matches = content.match(/`+/g);
  const longestRun = matches ? matches.reduce((max, m) => Math.max(max, m.length), 0) : 0;
  const fence = "`".repeat(Math.max(3, longestRun + 1));
  return `${fence}${language}\n${content}\n${fence}`;
}

/** Escapes special Markdown inline code ticks in identifiers or paths. */
export function inlineCode(text: string): string {
  if (text.length === 0) {
    return "";
  }
  const matches = text.match(/`+/g);
  const longestRun = matches ? matches.reduce((max, m) => Math.max(max, m.length), 0) : 0;
  const ticks = "`".repeat(longestRun + 1);
  const needsPadding =
    text.startsWith("`") ||
    text.endsWith("`") ||
    (text.startsWith(" ") && text.endsWith(" ") && text.trim().length > 0);
  return needsPadding ? `${ticks} ${text} ${ticks}` : `${ticks}${text}${ticks}`;
}

function splitUniqueCsv(source: string, lowercase: boolean): string[] {
  const seen = new Set<string>();
  const items: string[] = [];

  for (const part of source.split(",")) {
    const cleaned = lowercase ? part.trim().toLowerCase() : part.trim();
    if (cleaned && !seen.has(cleaned)) {
      seen.add(cleaned);
      items.push(cleaned);
    }
  }

  return items;
}

/** Splits a comma-separated preference string into clean unique entries. */
export function parseCsvPreference(raw: string | undefined, fallback: string[], lowercase = false): string[] {
  const parsed = raw?.trim() ? splitUniqueCsv(raw, lowercase) : [];
  if (parsed.length > 0) {
    return parsed;
  }
  return splitUniqueCsv(fallback.join(","), lowercase);
}

/** Escapes inline Markdown formatting characters in plain text. */
export function escapeMarkdownText(text: string): string {
  return text.replace(/[\\*_[\]]/g, "\\$&");
}

/** Collapses newlines and escapes unescaped pipe characters for a single GFM table cell. */
export function escapeMarkdownCell(value: string): string {
  return value
    .replace(/\r\n|\r|\n/g, " ")
    .replace(/(\\*)\|/g, (_, slashes: string) => (slashes.length % 2 === 0 ? `${slashes}\\|` : `${slashes}|`))
    .trim();
}

/** Builds a clean GitHub-Flavored Markdown table. */
export function buildMarkdownTable(headers: string[], rows: string[][]): string {
  if (headers.length === 0 || rows.length === 0) {
    return "";
  }
  const head = `| ${headers.map(escapeMarkdownCell).join(" | ")} |`;
  const sep = `| ${headers.map(() => "---").join(" | ")} |`;
  const body = rows.map((row) => `| ${headers.map((_, idx) => escapeMarkdownCell(row[idx] ?? "")).join(" | ")} |`);
  return [head, sep, ...body].join("\n");
}

/** Builds a two-column Key / Value Markdown table, omitting rows with empty keys. */
export function buildKeyValueTable(rows: Array<[string, string]>, keyHeader = "Metric", valueHeader = "Value"): string {
  const validRows = rows.filter(([k]) => k.trim().length > 0);
  return buildMarkdownTable(
    [keyHeader, valueHeader],
    validRows.map(([k, v]) => [`**${escapeMarkdownText(k.trim())}**`, v]),
  );
}

/** Formats a millisecond timestamp as a short relative age label. */
export function formatRelativeAge(timestampMs: number | null | undefined): string {
  if (!timestampMs || !Number.isFinite(timestampMs) || timestampMs <= 0) {
    return "unknown";
  }
  const diffSec = Math.max(0, Math.floor((Date.now() - timestampMs) / 1000));
  if (diffSec < 10) {
    return "just now";
  }
  if (diffSec < 60) {
    return `${diffSec}s ago`;
  }
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) {
    return `${mins}m ago`;
  }
  const hours = Math.floor(mins / 60);
  if (hours < 24) {
    return `${hours}h ago`;
  }
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

/** Formats a concise status badge string when showing cached or stale data. */
export function formatCacheBadge(state: {
  isCached: boolean;
  isLoading: boolean;
  error?: Error;
  updatedAt: number | null;
}): string | null {
  if (state.isCached) {
    const age = formatRelativeAge(state.updatedAt);
    if (state.isLoading) {
      return `Cached (${age} · Updating...)`;
    }
    if (state.error) {
      return `Cached (${age} · Refresh failed)`;
    }
    return `Cached (${age})`;
  }
  if (state.error && state.updatedAt) {
    if (state.isLoading) {
      return "Updating...";
    }
    const age = formatRelativeAge(state.updatedAt);
    return `Stale (${age} · Refresh failed)`;
  }
  return null;
}

/** Formats an epoch timestamp (seconds) in local time. */
export function formatTimestamp(epochSeconds: number | null | undefined): string {
  if (!epochSeconds || !Number.isFinite(epochSeconds) || epochSeconds <= 0) {
    return "Unknown";
  }
  const date = new Date(epochSeconds * 1000);
  if (Number.isNaN(date.getTime())) {
    return "Unknown";
  }
  return date.toLocaleString();
}

const REDACTED_VALUE = "[REDACTED]";

const SENSITIVE_CLI_FLAGS = new Set(["--key", "-p", "-P"]);
const SENSITIVE_LONG_FLAG_PATTERN =
  /^--[a-z0-9._-]*(?:pass(?:word|phrase|wd)?|secret|token|api[-_]?key|apikey|auth|psk|private[-_]?key|cred(?:ential)?s?|cookie|session|bearer)[a-z0-9._-]*$/i;
const USER_PASS_FLAGS = new Set(["-u", "-U", "--user", "--proxy-user"]);
const ATTACHED_SHORT_SECRET_PATTERN = /^(-[pP])(.+)$/;
const ATTACHED_SHORT_USERPASS_PATTERN = /^(-[uU])([^:\s]+):(.+)$/;
const SHELL_BINARY_PATTERN = /(?:^|\/)(?:sh|ash|bash|dash|zsh|ksh|busybox)$/i;
const SHELL_COMMAND_FLAG_PATTERN = /^-[a-z]*[ce]$/;

const SENSITIVE_ENV_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;
const SENSITIVE_ENV_SECRET_PATTERN =
  /(PASS|PASSWORD|PASSWD|PASSPHRASE|SECRET|TOKEN|API_KEY|APIKEY|AUTH|PSK|PRIVATE_KEY|CRED|COOKIE|SESSION|BEARER)/i;
const URL_CREDENTIAL_PATTERN = /([a-zA-Z][a-zA-Z\d+\-.]*:\/\/[^/\s:@?#]*:)([^/\s?#]+)@/g;
const URL_QUERY_SECRET_PATTERN =
  /([?&](?:token|access[-_]?token|refresh[-_]?token|api[-_]?key|apikey|key|secret|password|pass|passwd|passphrase|auth|sig|signature|session|cookie)=)([^&#\s]+)/gi;
const SENSITIVE_HEADER_VALUE_PATTERN =
  /((?:Proxy-)?Authorization:\s*(?:(?:Bearer|Basic|Token|Digest|Negotiate|OAuth)\s+)?|(?:X-Api-Key|X-Auth-Token|Cookie):\s*)(.+)$/i;
const SENSITIVE_HEADER_NAME_PATTERN = /^(?:(?:Proxy-)?Authorization|X-Api-Key|X-Auth-Token|Cookie):$/i;
const AUTH_SCHEME_PATTERN = /^(?:Bearer|Basic|Token|Digest|Negotiate|OAuth)$/i;
const KERNEL_THREAD_PATTERN = /^\[[^\]]+\]$/;

function isSensitiveFlag(flag: string): boolean {
  if (SENSITIVE_CLI_FLAGS.has(flag) || SENSITIVE_CLI_FLAGS.has(flag.toLowerCase())) {
    return true;
  }
  return SENSITIVE_LONG_FLAG_PATTERN.test(flag);
}

function isUserPassFlag(flag: string): boolean {
  return USER_PASS_FLAGS.has(flag) || USER_PASS_FLAGS.has(flag.toLowerCase());
}

function redactUserPassValue(value: string): string {
  const colonIndex = value.indexOf(":");
  if (colonIndex === -1) {
    return value;
  }
  return `${value.slice(0, colonIndex)}:${REDACTED_VALUE}`;
}

function redactInlineSecrets(value: string): string {
  let result = value.replace(SENSITIVE_HEADER_VALUE_PATTERN, `$1${REDACTED_VALUE}`);
  result = result.replace(URL_CREDENTIAL_PATTERN, `$1${REDACTED_VALUE}@`);
  result = result.replace(URL_QUERY_SECRET_PATTERN, `$1${REDACTED_VALUE}`);
  return result;
}

function sanitizeTokenSequence(tokens: string[], depth = 0): string[] {
  const sanitized: string[] = [];
  let redactNextCount = 0;
  let redactNextUserPass = false;
  let sanitizeNextShellCommand = false;
  let seenShellBinary = false;

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (sanitizeNextShellCommand) {
      sanitizeNextShellCommand = false;
      sanitized.push(depth < 2 ? sanitizeCommandLineInternal(token, depth + 1) : REDACTED_VALUE);
      continue;
    }

    if (redactNextUserPass) {
      redactNextUserPass = false;
      sanitized.push(redactUserPassValue(token));
      continue;
    }

    if (redactNextCount > 0) {
      redactNextCount -= 1;
      if (redactNextCount === 1 && AUTH_SCHEME_PATTERN.test(token)) {
        sanitized.push(token);
      } else {
        sanitized.push(REDACTED_VALUE);
        redactNextCount = 0;
      }
      continue;
    }

    if (i <= 1 && SHELL_BINARY_PATTERN.test(token)) {
      seenShellBinary = true;
    }

    if (seenShellBinary && SHELL_COMMAND_FLAG_PATTERN.test(token)) {
      sanitized.push(token);
      sanitizeNextShellCommand = true;
      continue;
    }

    if (isSensitiveFlag(token)) {
      sanitized.push(token);
      redactNextCount = 1;
      continue;
    }

    if (isUserPassFlag(token)) {
      sanitized.push(token);
      redactNextUserPass = true;
      continue;
    }

    const attachedSecret = ATTACHED_SHORT_SECRET_PATTERN.exec(token);
    if (attachedSecret) {
      sanitized.push(`${attachedSecret[1]}${REDACTED_VALUE}`);
      continue;
    }

    const attachedUserPass = ATTACHED_SHORT_USERPASS_PATTERN.exec(token);
    if (attachedUserPass) {
      sanitized.push(`${attachedUserPass[1]}${attachedUserPass[2]}:${REDACTED_VALUE}`);
      continue;
    }

    if (SENSITIVE_HEADER_NAME_PATTERN.test(token)) {
      sanitized.push(token);
      const next = tokens[i + 1];
      if (next !== undefined) {
        redactNextCount = AUTH_SCHEME_PATTERN.test(next) && tokens[i + 2] !== undefined ? 2 : 1;
      }
      continue;
    }

    const eqIndex = token.indexOf("=");
    if (eqIndex > 0) {
      const key = token.slice(0, eqIndex);
      const val = token.slice(eqIndex + 1);
      if (isSensitiveFlag(key)) {
        sanitized.push(`${key}=${REDACTED_VALUE}`);
        continue;
      }
      if (isUserPassFlag(key)) {
        sanitized.push(`${key}=${redactUserPassValue(val)}`);
        continue;
      }
      if (SENSITIVE_ENV_NAME_PATTERN.test(key) && SENSITIVE_ENV_SECRET_PATTERN.test(key)) {
        sanitized.push(`${key}=${REDACTED_VALUE}`);
        continue;
      }
    }

    sanitized.push(redactInlineSecrets(token));
  }

  return sanitized;
}

/** Redacts passwords, tokens, and credentials from an array of CLI arguments. */
export function sanitizeCommandArgs(args: string[]): string[] {
  return sanitizeTokenSequence(args, 0);
}

interface CommandSegment {
  kind: "ws" | "token";
  raw: string;
  unquoted: string;
  outerQuote: "'" | '"' | null;
}

function tokenizeCommandLine(input: string): CommandSegment[] {
  const segments: CommandSegment[] = [];
  let i = 0;

  while (i < input.length) {
    if (/\s/.test(input[i])) {
      const start = i;
      while (i < input.length && /\s/.test(input[i])) {
        i += 1;
      }
      segments.push({ kind: "ws", raw: input.slice(start, i), unquoted: "", outerQuote: null });
      continue;
    }

    const start = i;
    let unquoted = "";
    let outerQuote: "'" | '"' | null = null;
    let quoteSegments = 0;

    while (i < input.length && !/\s/.test(input[i])) {
      const ch = input[i];
      if (ch === "'" || ch === '"') {
        const quote = ch;
        const segmentStart = i;
        quoteSegments += 1;
        i += 1;
        while (i < input.length && input[i] !== quote) {
          if (quote === '"' && input[i] === "\\" && i + 1 < input.length) {
            unquoted += input[i + 1];
            i += 2;
          } else {
            unquoted += input[i];
            i += 1;
          }
        }
        if (i < input.length && input[i] === quote) {
          i += 1;
        }
        if (segmentStart === start && (i >= input.length || /\s/.test(input[i])) && quoteSegments === 1) {
          outerQuote = quote;
        }
      } else if (ch === "\\" && i + 1 < input.length) {
        unquoted += input[i + 1];
        i += 2;
      } else {
        unquoted += ch;
        i += 1;
      }
    }

    segments.push({
      kind: "token",
      raw: input.slice(start, i),
      unquoted,
      outerQuote,
    });
  }

  return segments;
}

function sanitizeCommandLineInternal(input: string, depth: number): string {
  if (!input) {
    return input;
  }

  const segments = tokenizeCommandLine(input);
  const tokenSegments = segments.filter((segment) => segment.kind === "token");
  if (tokenSegments.length === 0) {
    return input;
  }

  const sanitizedTokens = sanitizeTokenSequence(
    tokenSegments.map((segment) => segment.unquoted),
    depth,
  );
  let tokenIdx = 0;

  return segments
    .map((segment) => {
      if (segment.kind === "ws") {
        return segment.raw;
      }
      const nextValue = sanitizedTokens[tokenIdx];
      tokenIdx += 1;
      if (nextValue === segment.unquoted) {
        return segment.raw;
      }
      if (segment.outerQuote && nextValue !== REDACTED_VALUE) {
        return `${segment.outerQuote}${nextValue}${segment.outerQuote}`;
      }
      return nextValue;
    })
    .join("");
}

/** Redacts passwords, tokens, and credentials from a shell/process command line while preserving readable flags and paths. */
export function sanitizeCommandLine(input: string): string {
  return sanitizeCommandLineInternal(input, 0);
}

function isEnvAssignmentToken(token: string): boolean {
  const eqIndex = token.indexOf("=");
  return eqIndex > 0 && SENSITIVE_ENV_NAME_PATTERN.test(token.slice(0, eqIndex));
}

/** Strips all CLI arguments from a process command line for safe persistence in Cache, retaining only the executable or kernel thread name. */
export function stripCommandLineArgs(command: string): string {
  const trimmed = command.trim();
  if (!trimmed) {
    return "";
  }
  if (KERNEL_THREAD_PATTERN.test(trimmed)) {
    return trimmed;
  }
  const tokens = tokenizeCommandLine(trimmed)
    .filter((segment) => segment.kind === "token")
    .map((segment) => segment.unquoted)
    .filter(Boolean);
  if (tokens.length === 0) {
    return "";
  }
  const executable = tokens.find((token) => !isEnvAssignmentToken(token));
  if (!executable) {
    return REDACTED_VALUE;
  }
  return redactInlineSecrets(executable);
}

/** Strips all CLI arguments from a procd command array for safe persistence in Cache, retaining only the executable path. */
export function stripCommandArgsFromArray(args: string[]): string[] {
  const executable = args.find((arg) => arg.trim().length > 0 && !isEnvAssignmentToken(arg.trim()));
  if (!executable) {
    return [];
  }
  const stripped = stripCommandLineArgs(executable);
  return stripped ? [stripped] : [];
}

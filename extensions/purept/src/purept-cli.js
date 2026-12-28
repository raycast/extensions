import { execFile } from "node:child_process";
import { accessSync, constants } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { redactSensitiveText, redactTrackerURL } from "./redactor.js";

/**
 * @callback ExecFileCallback
 * @param {Error | null} error
 * @param {string} stdout
 * @param {string} stderr
 * @returns {void}
 */

/**
 * @callback ExecFileLike
 * @param {string} file
 * @param {string[]} args
 * @param {{ timeout?: number, maxBuffer?: number }} options
 * @param {ExecFileCallback} callback
 * @returns {unknown}
 */

const DEFAULT_CLI_CANDIDATES = [
  "/Applications/PurePT.app/Contents/Helpers/purept",
  join(homedir(), "Applications/PurePT.app/Contents/Helpers/purept"),
  "/opt/homebrew/bin/purept",
  "/usr/local/bin/purept",
];

/**
 * Checks whether a filesystem path is executable.
 * @param {string} path
 * @returns {boolean}
 */
function defaultIsExecutable(path) {
  try {
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolves the `purept` CLI binary path without invoking a shell.
 * @param {string | undefined} configuredPath
 * @param {{ isExecutable?: (p: string) => boolean, candidates?: string[] }} [deps]
 * @returns {string}
 */
export function resolvePurePTCLIPath(configuredPath, deps = {}) {
  const isExecutable = deps.isExecutable ?? defaultIsExecutable;
  const trimmed = String(configuredPath ?? "").trim();
  if (trimmed) {
    return trimmed;
  }
  const candidates = deps.candidates ?? DEFAULT_CLI_CANDIDATES;
  for (const candidate of candidates) {
    if (isExecutable(candidate)) {
      return candidate;
    }
  }
  return "purept";
}

/**
 * Builds an argv array for `purept` subcommands (never shell-interpolated).
 * @param {string} subcommand
 * @param {string[]} [subArgs]
 * @param {{ server?: string, json?: boolean }} [options]
 * @returns {string[]}
 */
export function buildCLIArgs(subcommand, subArgs = [], options = {}) {
  const server = String(options.server ?? "").trim();
  const flags = [];
  if (server) {
    flags.push(`--server=${server}`);
  }
  if (options.json !== false) {
    flags.push("--json");
  }
  const sepIndex = subArgs.indexOf("--");
  if (sepIndex === -1) {
    return [subcommand, ...subArgs, ...flags];
  }
  return [
    subcommand,
    ...subArgs.slice(0, sepIndex),
    ...flags,
    ...subArgs.slice(sepIndex),
  ];
}

/**
 * Builds `purept add` arguments with `--flag=<value>` and `--` before
 * `<source>` so hyphen-prefixed values never trigger flag parsing.
 * @param {{ source: string, dir?: string, labels?: string, paused?: boolean }} input
 * @returns {string[]}
 */
export function buildAddTorrentArgs(input) {
  const source = String(input.source ?? "").trim();
  if (!source) {
    throw new Error("Torrent source is required");
  }
  const args = [];
  const dir = String(input.dir ?? "").trim();
  if (dir) {
    args.push(`--dir=${dir}`);
  }
  const labels = String(input.labels ?? "").trim();
  if (labels) {
    args.push(`--labels=${labels}`);
  }
  if (input.paused) {
    args.push("--paused");
  }
  args.push("--", source);
  return args;
}

/**
 * Escapes CommonMark/GFM punctuation so untrusted strings render as plain text.
 * @param {string} value
 * @param {{ singleLine?: boolean }} [options]
 * @returns {string}
 */
function escapeMarkdownText(value, options = {}) {
  let text = String(value ?? "").replace(/\r\n|\r/g, "\n");
  if (options.singleLine) {
    text = text.replace(/\n+/g, " ");
  }
  text = text.replace(/([\\`*_{}[\]()#+\-!<>|~])/g, "\\$1");
  if (!options.singleLine) {
    text = text
      .replace(/^([ \t]*)=/gm, "$1\\=")
      .replace(/^([ \t]*\d+)([.)])/gm, "$1\\$2");
  }
  return text;
}

/**
 * Wraps untrusted text in a fenced code block that inner backticks cannot close.
 * @param {string} value
 * @returns {string}
 */
function formatFencedCodeBlock(value) {
  const normalized = String(value ?? "").replace(/\r\n|\r/g, "\n");
  let maxRun = 0;
  for (const match of normalized.matchAll(/`+/g)) {
    if (match[0].length > maxRun) {
      maxRun = match[0].length;
    }
  }
  const fence = "`".repeat(Math.max(3, maxRun + 1));
  const trailingNewline = normalized.endsWith("\n") ? "" : "\n";
  return `${fence}text\n${normalized}${trailingNewline}${fence}`;
}

/**
 * Builds escaped Markdown details for a diagnosed tracker error item.
 * @param {{
 *   torrentName: string,
 *   title?: string,
 *   redactedErrorMessage: string,
 *   explanation?: string,
 *   recommendedAction?: string
 * }} item
 * @returns {string}
 */
export function buildDiagnosisMarkdown(item) {
  const sections = [
    `# ${escapeMarkdownText(item.torrentName, { singleLine: true })}`,
  ];
  if (item.title) {
    sections.push(
      `**${escapeMarkdownText(item.title, { singleLine: true })}**`,
    );
  }
  if (item.redactedErrorMessage) {
    sections.push(formatFencedCodeBlock(item.redactedErrorMessage));
  }
  if (item.explanation) {
    sections.push(`## Explanation\n${escapeMarkdownText(item.explanation)}`);
  }
  if (item.recommendedAction) {
    sections.push(
      `## Recommended Action\n${escapeMarkdownText(item.recommendedAction)}`,
    );
  }
  return sections.join("\n\n");
}

/**
 * Recursively redacts sensitive strings and dynamic object keys in parsed CLI JSON.
 * @param {unknown} value
 * @returns {unknown}
 */
function redactParsedJSON(value) {
  if (typeof value === "string") {
    return redactSensitiveText(value);
  }
  if (Array.isArray(value)) {
    return value.map(redactParsedJSON);
  }
  if (value !== null && typeof value === "object") {
    /** @type {Record<string, unknown>} */
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[redactSensitiveText(k)] = redactParsedJSON(v);
    }
    return out;
  }
  return value;
}

/**
 * Returns true if `value` is a non-null, non-array object.
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * Returns true if `value` is a finite number.
 * @param {unknown} value
 * @returns {value is number}
 */
function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

/**
 * Returns true if `value` is an array of strings.
 * @param {unknown} value
 * @returns {value is string[]}
 */
function isStringArray(value) {
  return (
    Array.isArray(value) && value.every((item) => typeof item === "string")
  );
}

/**
 * Validates that parsed CLI JSON matches the expected shape for `subcommand`.
 * @param {string} subcommand
 * @param {unknown} data
 * @returns {boolean}
 */
function validateCLIOutput(subcommand, data) {
  if (!isPlainObject(data)) {
    return false;
  }
  switch (subcommand) {
    case "status":
      return (
        typeof data.serverName === "string" &&
        typeof data.engine === "string" &&
        typeof data.isPTSafe === "boolean" &&
        isStringArray(data.unsafeProtocols) &&
        typeof data.isTurtleModeEnabled === "boolean" &&
        isFiniteNumber(data.uploadSpeedBytesPerSecond) &&
        isFiniteNumber(data.downloadSpeedBytesPerSecond) &&
        isFiniteNumber(data.activeTorrentCount) &&
        isFiniteNumber(data.seedingTorrentCount) &&
        isFiniteNumber(data.pausedTorrentCount) &&
        isFiniteNumber(data.errorTorrentCount) &&
        isFiniteNumber(data.protectedHitAndRunCount) &&
        Array.isArray(data.topHitAndRunTimers) &&
        data.topHitAndRunTimers.every(
          (timer) =>
            isPlainObject(timer) &&
            typeof timer.id === "string" &&
            typeof timer.torrentName === "string" &&
            typeof timer.remainingSummary === "string",
        )
      );
    case "errors":
      return (
        typeof data.serverName === "string" &&
        Array.isArray(data.diagnoses) &&
        data.diagnoses.every(
          (item) =>
            isPlainObject(item) &&
            typeof item.torrentID === "string" &&
            typeof item.torrentName === "string" &&
            typeof item.redactedErrorMessage === "string" &&
            isStringArray(item.trackerHosts),
        )
      );
    case "turtle":
      return (
        typeof data.serverName === "string" &&
        typeof data.isEnabled === "boolean" &&
        isFiniteNumber(data.altSpeedDownKBps) &&
        isFiniteNumber(data.altSpeedUpKBps)
      );
    case "reannounce":
      return (
        typeof data.serverName === "string" &&
        isStringArray(data.reannouncedIDs) &&
        Array.isArray(data.skippedCooldown) &&
        data.skippedCooldown.every(
          (entry) =>
            isPlainObject(entry) &&
            typeof entry.torrentID === "string" &&
            isFiniteNumber(entry.retryAfterSeconds),
        )
      );
    case "add":
      return (
        typeof data.serverName === "string" &&
        typeof data.torrentName === "string" &&
        typeof data.isDuplicate === "boolean" &&
        typeof data.paused === "boolean"
      );
    default:
      return true;
  }
}

/**
 * Redacts verbatim URL arguments echoed in CLI errors before running general redaction.
 * @param {string} message
 * @param {string[]} subArgs
 * @returns {string}
 */
function redactCLIErrorMessage(message, subArgs) {
  let out = String(message ?? "");
  for (const arg of subArgs) {
    if (arg && (arg.includes("://") || /^magnet:\?/i.test(arg))) {
      out = out.split(arg).join(redactTrackerURL(arg));
    }
  }
  return redactSensitiveText(out);
}

/**
 * Builds a concise error message without echoing Node's `Command failed: <bin> <args...>` line.
 * @param {string} subcommand
 * @param {import("node:child_process").ExecFileException} execErr
 * @returns {string}
 */
function formatExecFailureFallback(subcommand, execErr) {
  const errCode = execErr.code;
  const errMessage = String(execErr.message ?? "").trim();
  if (execErr.killed && execErr.signal) {
    return `PurePT CLI '${subcommand}' was terminated (${execErr.signal})`;
  }
  if (typeof errCode === "number") {
    return `PurePT CLI '${subcommand}' failed with exit code ${errCode}`;
  }
  if (typeof errCode === "string" && errCode) {
    return `PurePT CLI '${subcommand}' failed (${errCode})`;
  }
  if (errMessage && !/^Command failed:/i.test(errMessage)) {
    return errMessage;
  }
  return `PurePT CLI '${subcommand}' failed`;
}

/**
 * Executes the `purept` CLI via `execFile` (no shell) and parses redacted JSON output.
 * @param {string} subcommand
 * @param {string[]} [subArgs]
 * @param {{ cliPath?: string, server?: string, execFileImpl?: ExecFileLike }} [options]
 * @returns {Promise<any>}
 */
export function runPurePTCLI(subcommand, subArgs = [], options = {}) {
  const binPath = resolvePurePTCLIPath(options.cliPath);
  const args = buildCLIArgs(subcommand, subArgs, {
    server: options.server,
    json: true,
  });
  /** @type {ExecFileLike} */
  const execFn = options.execFileImpl ?? execFile;

  return new Promise((resolve, reject) => {
    execFn(
      binPath,
      args,
      { timeout: 15000, maxBuffer: 4 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) {
          const execErr =
            /** @type {import("node:child_process").ExecFileException} */ (err);
          const trimmedStderr = String(stderr ?? "").trim();
          const errMessage = String(execErr.message ?? "").trim();
          const errCode = execErr.code;
          if (
            errCode === "ENOENT" ||
            /\bENOENT\b/.test(trimmedStderr) ||
            /\bENOENT\b/.test(errMessage)
          ) {
            reject(
              new Error(
                redactSensitiveText(
                  `PurePT CLI not found (${binPath}). Install PurePT via 'brew install --cask meqiangxu/tap/purept' or GitHub Releases, or set the "purept CLI Path" preference in Raycast.`,
                ),
              ),
            );
            return;
          }
          let message = trimmedStderr
            ? trimmedStderr
            : formatExecFailureFallback(subcommand, execErr);
          if (trimmedStderr) {
            try {
              const parsedErr = JSON.parse(trimmedStderr);
              if (parsedErr && typeof parsedErr.error === "string") {
                message = parsedErr.error;
              }
            } catch {
              // Keep raw stderr when non-JSON
            }
          }
          reject(new Error(redactCLIErrorMessage(message, subArgs)));
          return;
        }

        const rawOut = String(stdout ?? "").trim();
        if (!rawOut) {
          reject(new Error(`Empty output from purept CLI '${subcommand}'`));
          return;
        }
        /** @type {unknown} */
        let parsed;
        try {
          parsed = redactParsedJSON(JSON.parse(rawOut));
        } catch {
          reject(
            new Error(
              `Invalid JSON from purept CLI: ${redactSensitiveText(rawOut)}`,
            ),
          );
          return;
        }
        if (!validateCLIOutput(subcommand, parsed)) {
          reject(
            new Error(`Unexpected output from purept CLI '${subcommand}'`),
          );
          return;
        }
        resolve(parsed);
      },
    );
  });
}

/**
 * Formats byte/s throughput cleanly for Raycast list items.
 * @param {number} bytesPerSecond
 * @returns {string}
 */
export function formatSpeed(bytesPerSecond) {
  const value = Math.max(0, Number(bytesPerSecond) || 0);
  if (value < 1024) return `${Math.round(value)} B/s`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB/s`;
  if (value < 1024 * 1024 * 1024)
    return `${(value / (1024 * 1024)).toFixed(1)} MB/s`;
  return `${(value / (1024 * 1024 * 1024)).toFixed(2)} GB/s`;
}

/**
 * Formats a concise, redacted HUD summary for `purept add` outcomes.
 * @param {{ serverName: string, torrentName: string, isDuplicate?: boolean, paused?: boolean }} result
 * @returns {string}
 */
export function formatAddTorrentHUD(result) {
  const name = redactSensitiveText(result.torrentName);
  const server = redactSensitiveText(result.serverName);
  if (result.isDuplicate) {
    return `Already in ${server}: '${name}' (duplicate)`;
  }
  if (result.paused) {
    return `Added '${name}' to ${server} (paused)`;
  }
  return `Added '${name}' to ${server}`;
}

/**
 * Formats a concise, redacted HUD summary for `purept reannounce --errors`.
 * @param {{
 *   serverName: string,
 *   reannouncedIDs: string[],
 *   skippedCooldown: Array<{ torrentID: string, retryAfterSeconds: number }>,
 *   truncatedCount?: number
 * }} result
 * @returns {string}
 */
export function formatReannounceHUD(result) {
  const server = redactSensitiveText(result.serverName);
  const base =
    `PurePT (${server}): Re-announced ${result.reannouncedIDs.length}, ` +
    `skipped ${result.skippedCooldown.length} on cooldown`;
  const truncated = Number(result.truncatedCount ?? 0);
  if (truncated > 0) {
    return `${base}, ${truncated} truncated`;
  }
  return base;
}

/**
 * Feedback / diagnostics helper (N20, FR-B10).
 *
 * Builds a PRIVACY-SAFE diagnostic context the user can copy and paste into a
 * GitHub issue or PR. Nothing is ever sent automatically — there is no telemetry
 * and no network upload here (NFR-5). The bundle deliberately excludes real
 * identifiers (tailnet DNS name, device names/IDs, IPs, account emails, keys/
 * tokens); raw error text/stderr stays in the local "Copy Error" / doctor
 * diagnostics, which the user must redact manually before sharing.
 *
 * Read-only: gathers context via the existing adapter + Raycast `environment`.
 */
import { LocalStorage, environment } from "@raycast/api";
import { homedir, release as osRelease } from "node:os";
import { dataplaneEnabled } from "../api/surge";
import { TscliError, getStoredActiveTailnet, prefs, tscliVersion, writeProtectionStatus } from "../api/tscli";

/** Keep in sync with CHANGELOG.md (the Raycast schema has no package.json version field). */
export const EXTENSION_VERSION = "1.2.0";
export const REPO_URL = "https://github.com/skyjia/tscli-raycast";
export const ISSUES_URL = `${REPO_URL}/issues`;
export const NEW_ISSUE_URL = `${REPO_URL}/issues/new/choose`;
export const BUG_TEMPLATE_URL = `${REPO_URL}/issues/new?template=bug_report.yml`;
export const FEATURE_TEMPLATE_URL = `${REPO_URL}/issues/new?template=feature_request.yml`;
export const PR_URL = `${REPO_URL}/pulls`;

/** Only safe, non-identifying error fields are ever stashed/shared. */
export interface FeedbackErrorContext {
  kind: string;
  command: string;
  hint?: string;
}

const FEEDBACK_ERROR_KEY = "feedbackError";

/**
 * Reduce a tscli argv to its subcommand path. tscli puts subcommand words first
 * and all flags/values after (the session `-n <tailnet>` is appended last and is
 * not part of the error's args), so we keep the leading non-flag tokens and stop
 * at the first flag. This drops every flag value — `--device <id>`, `--user
 * <email>`, `--entry domain=ns`, `-n <tailnet>` — regardless of bool vs `=` form,
 * so no identifier can leak. A flag-leading argv (not produced by tscli) yields
 * the safe "(unknown)".
 */
export function sanitizeCommand(args: string[]): string {
  const out: string[] = [];
  for (const a of args) {
    if (a.startsWith("-")) break;
    out.push(a);
  }
  return out.join(" ") || "(unknown)";
}

/** Redact the macOS username from a path (home dir → ~). */
export function redactPath(p?: string): string {
  if (!p?.trim()) return "auto-discovered (which / homebrew / usr-local)";
  const home = homedir();
  const trimmed = p.trim();
  if (trimmed.startsWith(home)) return "~" + trimmed.slice(home.length);
  return trimmed.replace(/\/Users\/[^/]+/g, "/Users/<user>");
}

/** Build the safe error context from a thrown error (kind + sanitized command + generic hint). */
export function feedbackErrorFrom(error: unknown): FeedbackErrorContext {
  if (error instanceof TscliError) {
    return { kind: error.kind, command: sanitizeCommand(error.args), hint: error.hint };
  }
  return { kind: "unknown", command: "(unknown)" };
}

/** Stash the safe error context at the problem site (ErrorList) for the report-issue command. */
export async function stashFeedbackError(ctx: FeedbackErrorContext): Promise<void> {
  try {
    await LocalStorage.setItem(FEEDBACK_ERROR_KEY, JSON.stringify(ctx));
  } catch {
    /* best-effort; the report command still works without it */
  }
}

export async function readFeedbackError(): Promise<FeedbackErrorContext | undefined> {
  try {
    const v = await LocalStorage.getItem(FEEDBACK_ERROR_KEY);
    if (typeof v !== "string" || !v) return undefined;
    const parsed = JSON.parse(v) as FeedbackErrorContext;
    return parsed?.kind ? parsed : undefined;
  } catch {
    return undefined;
  }
}

export async function clearFeedbackError(): Promise<void> {
  try {
    await LocalStorage.removeItem(FEEDBACK_ERROR_KEY);
  } catch {
    /* ignore */
  }
}

/**
 * Assemble the privacy-safe diagnostic context as Markdown (renders in a Detail
 * and copies cleanly as text). Never includes the tailnet value, device data, or
 * raw error message/stderr.
 */
export async function buildFeedbackContext(err?: FeedbackErrorContext): Promise<string> {
  let tscli = "unavailable";
  try {
    tscli = await tscliVersion();
  } catch (e) {
    tscli = `unavailable (${e instanceof TscliError ? e.kind : "unknown"})`;
  }

  const wp = await writeProtectionStatus();
  const overrideSet = !!prefs().tailnetOverride?.trim();
  const selected = !!(await getStoredActiveTailnet());
  const tailnetScope = overrideSet ? "preference override set" : selected ? "selected in-extension" : "tscli default";

  const lines = [
    `extension: tscli-raycast ${EXTENSION_VERSION} (${environment.isDevelopment ? "development" : "store"})`,
    `raycast: ${environment.raycastVersion}`,
    `macOS: Darwin ${osRelease()}`,
    `node: ${process.version}`,
    `tscli: ${tscli}`,
    `tscli path: ${redactPath(prefs().tscliPath)}`,
    `write protection: ${wp.on ? "ON" : "OFF"} (${wp.source === "override" ? "runtime toggle" : "preference default"})`,
    `surge data-plane: ${dataplaneEnabled() ? "enabled" : "disabled"} (opt-in)`,
    `tailnet scope: ${tailnetScope} (value redacted)`,
  ];
  if (err) {
    lines.push(`error kind: ${err.kind}`);
    lines.push(`tscli command: ${err.command}`);
  }

  const parts = [
    "## Diagnostic context (privacy-safe)",
    "",
    "> Generated by the tscli-raycast **Report Issue / Feedback** command. No real identifiers are included and nothing is sent automatically — copy and paste into your issue or PR as needed.",
    "",
    "```text",
    ...lines,
    "```",
  ];
  if (err?.hint) parts.push("", `**Adapter hint:** ${err.hint}`);
  parts.push(
    "",
    "### How to report",
    "1. Copy this context (action below) and paste it into the issue's *Diagnostic context* field.",
    "2. Describe what happened, steps to reproduce, and expected behavior.",
    "3. For raw error detail, use the error view's **Copy Error** or doctor's **Copy All Diagnostics** — these MAY contain real identifiers (tailnet name, device IDs, IPs, emails); **redact manually** before sharing. Never include API keys or tokens.",
    "",
    `New issue: ${NEW_ISSUE_URL}`,
  );
  return parts.join("\n");
}

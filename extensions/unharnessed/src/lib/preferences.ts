import { type Application, getPreferenceValues } from "@raycast/api";
import path from "path";
import { expandPath, isWindows } from "@/lib/platform";

export const THINKING_LEVELS = ["off", "minimal", "low", "medium", "high", "xhigh", "max"] as const;
export type ThinkingLevel = (typeof THINKING_LEVELS)[number];

export type TerminalChoice = "ghostty" | "iterm" | "terminal" | "windows-terminal" | "powershell";

export const DEFAULT_GOAL_TOKEN_BUDGET = 2_000_000;

export interface Settings {
  binary: string;
  projectRoots: string[];
  goalTokenBudget: number;
  defaultThinking?: ThinkingLevel;
  terminal: TerminalChoice;
  /** The Editor preference, when set; projects open in VS Code otherwise. */
  editor?: Application;
  /** The Sessions Folder preference, when set. */
  sessionsDirOverride?: string;
  /** The Quota Wait preference in milliseconds, passed as --background-wait-ms; undefined keeps Unharnessed's 10 minutes. */
  backgroundWaitMs?: number;
  /** The Auto-Continue preference: the menu bar continues goals that ended in error or were lost. */
  autoContinue: boolean;
}

function defaultBinary(): string {
  return isWindows
    ? expandPath("%LOCALAPPDATA%\\unharnessed\\current\\unharnessed.exe")
    : expandPath("~/.local/bin/unharnessed");
}

/** The longest wait the Quota Wait preference accepts: Unharnessed parks a session for at most a day. */
const MAX_QUOTA_WAIT_HOURS = 24;
const DEFAULT_QUOTA_WAIT_HOURS = 5;

/** Hours to milliseconds; empty means the default, 0 (or an invalid value) means Unharnessed's own wait. */
export function parseQuotaWait(value: string | undefined): number | undefined {
  const text = value?.trim().replace(",", ".");
  const hours = text ? Number(text) : DEFAULT_QUOTA_WAIT_HOURS;
  if (!Number.isFinite(hours) || hours <= 0) return undefined;
  return Math.round(Math.min(hours, MAX_QUOTA_WAIT_HOURS) * 3_600_000);
}

export function parsePositiveInteger(value: string | undefined): number | undefined {
  if (!value || !value.trim()) return undefined;
  const cleaned = value.replace(/[\s_,]/g, "");
  if (!/^\d+$/.test(cleaned)) return undefined;
  const parsed = Number(cleaned);
  return Number.isSafeInteger(parsed) && parsed >= 1 ? parsed : undefined;
}

function terminalFor(value: string | undefined): TerminalChoice {
  const windowsChoices: TerminalChoice[] = ["windows-terminal", "powershell"];
  const macChoices: TerminalChoice[] = ["ghostty", "iterm", "terminal"];
  const allowed = isWindows ? windowsChoices : macChoices;
  return allowed.includes(value as TerminalChoice) ? (value as TerminalChoice) : allowed[0];
}

export function getSettings(): Settings {
  const prefs = getPreferenceValues<Preferences>();
  const roots = [
    ...new Set(
      (prefs.projectRoots ?? "")
        .split(/[,;]/)
        .map((entry) => entry.trim())
        .filter(Boolean)
        .map((entry) => path.resolve(expandPath(entry))),
    ),
  ];
  const thinking = prefs.defaultThinking;
  return {
    binary: prefs.unharnessedPath?.trim() ? path.resolve(expandPath(prefs.unharnessedPath)) : defaultBinary(),
    projectRoots: roots,
    goalTokenBudget: parsePositiveInteger(prefs.goalTokenBudget) ?? DEFAULT_GOAL_TOKEN_BUDGET,
    defaultThinking: THINKING_LEVELS.includes(thinking as ThinkingLevel) ? (thinking as ThinkingLevel) : undefined,
    terminal: terminalFor(prefs.terminal),
    editor: prefs.editor,
    sessionsDirOverride: prefs.sessionsDir?.trim() ? path.resolve(expandPath(prefs.sessionsDir)) : undefined,
    backgroundWaitMs: parseQuotaWait(prefs.quotaWaitHours),
    autoContinue: prefs.autoContinue === true,
  };
}

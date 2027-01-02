import { getPreferenceValues } from "@raycast/api";
import { execFile } from "child_process";
import { ExtensionPreferences } from "../api/client";
import { tr } from "./i18n";

const TIDE_BUNDLE_ID = "tide.moreless.io";
const TIDE_FOCUS_URL = "tide://focus?shouldStart=true";
const DEFAULT_SHORTCUT_NAMES = ["FB Start Focus", "FB 开始专注"];

function execFileAsync(
  cmd: string,
  args: string[],
  timeout = 8000,
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout }, (err, stdout, stderr) => {
      if (err) return reject(err);
      resolve({ stdout: String(stdout ?? ""), stderr: String(stderr ?? "") });
    });
  });
}

async function listShortcuts(): Promise<string[]> {
  try {
    const { stdout } = await execFileAsync(
      "/usr/bin/shortcuts",
      ["list"],
      4000,
    );
    return stdout
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

export interface TideStartResult {
  ok: boolean;
  method: "shortcut" | "url" | "skipped";
  warning?: string;
}

export async function startTideFocus(): Promise<TideStartResult> {
  const prefs = getPreferenceValues<ExtensionPreferences>();
  if (!prefs.tideIntegration) {
    return { ok: true, method: "skipped" };
  }

  const configured = (prefs.tideShortcutName || "").trim();
  const candidates = configured
    ? [configured, ...DEFAULT_SHORTCUT_NAMES.filter((n) => n !== configured)]
    : DEFAULT_SHORTCUT_NAMES;

  const installed = await listShortcuts();
  const matchedShortcut = candidates.find((c) => installed.includes(c));

  if (matchedShortcut) {
    try {
      await Promise.race([
        execFileAsync("/usr/bin/shortcuts", ["run", matchedShortcut], 10000),
        new Promise((resolve) => setTimeout(resolve, 3500)),
      ]);
      return { ok: true, method: "shortcut" };
    } catch {
      // Fall through to URL scheme fallback
    }
  }

  try {
    await execFileAsync("/usr/bin/open", [TIDE_FOCUS_URL], 5000);
    const missingName = configured || DEFAULT_SHORTCUT_NAMES[0];
    return {
      ok: true,
      method: "url",
      warning: tr(
        `Shortcut "${missingName}" not found; launched Tide via URL`,
        `未找到快捷指令「${missingName}」，已用潮汐 URL 启动`,
      ),
    };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      method: "url",
      warning: tr(`Failed to start Tide: ${msg}`, `启动潮汐失败：${msg}`),
    };
  }
}

export async function stopTideFocus(): Promise<{
  ok: boolean;
  warning?: string;
}> {
  const prefs = getPreferenceValues<ExtensionPreferences>();
  if (!prefs.tideIntegration || prefs.quitTideOnStop === false) {
    return { ok: true };
  }

  try {
    const script = `if application id "${TIDE_BUNDLE_ID}" is running then tell application id "${TIDE_BUNDLE_ID}" to quit`;
    await execFileAsync("/usr/bin/osascript", ["-e", script], 5000);
    return { ok: true };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      warning: tr(`Failed to quit Tide: ${msg}`, `退出潮汐失败：${msg}`),
    };
  }
}

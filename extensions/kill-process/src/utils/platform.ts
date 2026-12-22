import { Image } from "@raycast/api";
import { Process } from "../types";

/**
 * Platform detection
 */
export const platform = process.platform;
export const isMac = platform === "darwin";
export const isWindows = platform === "win32";
type ProcessAction = "kill" | "restart";
export type CommandSpec = {
  executable: string;
  args: string[];
  env?: Record<string, string>;
};

/**
 * Raycast starts extensions without a locale, and in the C locale macOS `ps` escapes non-ASCII
 * bytes (`企业微信` prints as `M-dM-<M^AM-dM-8M^Z...`). A UTF-8 locale keeps names readable;
 * en_US also keeps the decimal point in `pcpu` (fr_FR prints `27,0`).
 */
const MAC_PS_ENV = { LC_ALL: "en_US.UTF-8" };

/**
 * Encode a PowerShell script to Base64 for safe execution via -EncodedCommand
 * This avoids shell escaping issues with special characters like $
 */
function encodePowerShellCommand(script: string): string {
  return Buffer.from(script, "utf16le").toString("base64");
}

function quotePosixShellArgument(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}

/**
 * Command that lists all processes on macOS. Windows reads its process list together with
 * CPU times and window state in one PowerShell run, see windows-snapshot.ts.
 */
export function getProcessListCommandSpec(): CommandSpec {
  return {
    executable: "ps",
    args: ["-eo", "pid,ppid,pcpu,rss,comm"],
    env: MAC_PS_ENV,
  };
}

/**
 * Get command to kill a process
 */
export function getKillCommand(pid: number, force = false): string {
  if (isWindows) {
    return force ? `taskkill /F /PID ${pid}` : `taskkill /PID ${pid}`;
  }
  return force ? `zsh -c 'sudo kill -9 ${pid}'` : `kill -9 ${pid}`;
}

/**
 * `descend` ends every descendant of each process first. A grouped macOS row turns it off: it names
 * the processes that belong to the app, and a descendant outside them, such as a command started
 * in a terminal, has to stay running.
 */
export function getKillTreeCommand(pids: number | number[], force = false, descend = true): string {
  const targetPids = [...new Set((Array.isArray(pids) ? pids : [pids]).filter((id) => Number.isInteger(id) && id > 0))];

  if (isWindows) {
    const primaryPid = targetPids[0] ?? (Array.isArray(pids) ? 0 : pids);
    return force ? `taskkill /F /T /PID ${primaryPid}` : `taskkill /T /PID ${primaryPid}`;
  }

  if (targetPids.length === 0) {
    return "true";
  }

  const descendLines = descend
    ? ['for child_pid in $(pgrep -P "$target_pid"); do', '    kill_tree "$child_pid"', "  done"].join("\n")
    : "";
  const signal = force ? "-9" : "-TERM";
  const killCommand = force ? "sudo kill" : "kill";
  const script = `
typeset -A visited
kill_tree() {
  local target_pid="$1"
  if [[ -n "\${visited[$target_pid]:-}" ]]; then
    return
  fi
  visited[$target_pid]=1
  local child_pid
  ${descendLines}
  ${killCommand} ${signal} "$target_pid" 2>/dev/null || true
}
for root_pid in ${targetPids.join(" ")}; do
  kill_tree "$root_pid"
done
`;

  return `zsh -c ${quotePosixShellArgument(script)}`;
}

/**
 * macOS command that kills all processes with a name. Windows does this in kill.ts, where
 * the name is compared literally and the result is verified.
 *
 * It shell-escapes the process name quotes to avoid breakage with names
 * containing quotes or special characters (e.g. "Foo's Bar").
 */
export function getKillAllCommand(processName: string, force = false): string {
  const escaped = processName.replace(/'/g, "'\\''");
  return force ? `PROC_NAME='${escaped}' zsh -c 'sudo killall "$PROC_NAME"'` : `killall '${escaped}'`;
}

function getMacBundlePath(path: string, extension: ".app" | ".prefPane"): string | null {
  const bundlePath = path.match(new RegExp(`(.+\\${extension})(?:\\/.*)?$`))?.[1];
  return bundlePath ?? null;
}

export function getRestartLaunchPath(process: Process): string | null {
  const path = process.path.trim();
  if (!path || path === "-") {
    return null;
  }

  if (isMac) {
    if (process.type === "app" || process.type === "aggregatedApp") {
      return getMacBundlePath(path, ".app") ?? (path.startsWith("/") ? path : null);
    }

    if (process.type === "prefPane") {
      return getMacBundlePath(path, ".prefPane") ?? path;
    }

    return path.startsWith("/") ? path : null;
  }

  if (isWindows) {
    return path;
  }

  return null;
}

export function hasRestartLaunchPath(process: Process): boolean {
  return getRestartLaunchPath(process) !== null;
}

export function getRestartCommand(process: Process): string | null {
  const launchPath = getRestartLaunchPath(process);
  if (!launchPath) {
    return null;
  }

  if (isMac) {
    if (
      process.type === "app" ||
      process.type === "prefPane" ||
      (process.type === "aggregatedApp" && (launchPath.endsWith(".app") || launchPath.endsWith(".prefPane")))
    ) {
      return `open ${quotePosixShellArgument(launchPath)}`;
    }

    return `nohup ${quotePosixShellArgument(launchPath)} >/dev/null 2>&1 &`;
  }

  return null;
}

export function getProcessRunningCheckCommand(pid: number): string {
  if (isWindows) {
    const script = `
$process = Get-Process -Id ${pid} -ErrorAction SilentlyContinue
if ($null -eq $process) { exit 1 }
exit 0
`;
    return `powershell -NoLogo -NoProfile -EncodedCommand ${encodePowerShellCommand(script)}`;
  }

  if (isMac) {
    return `ps -p ${pid} >/dev/null 2>&1`;
  }

  return `kill -0 ${pid}`;
}

/**
 * Parse macOS ps command output line
 * Format: pid ppid cpu mem path
 */
export function parseProcessLine(line: string): Partial<Process> | null {
  const trimmed = line.trim();
  if (!trimmed) return null;

  const match = trimmed.match(/(\d+)\s+(\d+)\s+(\d+[.|,]\d+)\s+(\d+)\s+(.*)/);
  if (!match) return null;

  const [, id, pid, cpu, mem, path] = match;
  return {
    id: parseInt(id),
    pid: parseInt(pid),
    cpu: parseFloat(cpu),
    mem: parseInt(mem),
    path,
    processName: path.match(/[^/]*$/)?.[0] ?? "",
  };
}

/**
 * Win32_Process reports some paths in extended-length form. The UNC prefix has to be
 * turned back into a leading double backslash rather than stripped, or the path stops
 * pointing anywhere and Restart kills a process it cannot relaunch.
 */
export function normalizeWindowsPath(path: string): string {
  return path.replace(/^\\\\\?\\UNC\\/i, "\\\\").replace(/^\\\\\?\\(?=[A-Za-z]:\\)/, "");
}

/**
 * Detect process type based on path
 */
export function getProcessType(path: string): Process["type"] {
  if (isMac) {
    if (path.includes(".prefPane")) return "prefPane";
    if (path.includes(".app/")) return "app";
    return "binary";
  }

  if (isWindows) {
    const lowerPath = path.toLowerCase();
    const isApp =
      lowerPath.endsWith(".exe") && (lowerPath.includes("program files") || lowerPath.includes("applications"));
    return isApp ? "app" : "binary";
  }

  return "binary";
}

/**
 * Extract application name from path
 */
export function getAppName(path: string, processName: string): string | undefined {
  if (isMac) {
    return path.match(/(?<=\/)[^/]+(?=\.app\/)/)?.[0];
  }
  if (isWindows) {
    return processName.replace(/\.exe$/i, "");
  }
  return processName;
}

/**
 * Get file icon for a process
 */
export function getFileIcon(process: Process): Image.ImageLike {
  if (isMac) {
    if (process.type === "prefPane") {
      return { fileIcon: process.path?.replace(/(.+\.prefPane)(.+)/, "$1") ?? "" };
    }
    if (process.type === "app" || process.type === "aggregatedApp") {
      const bundlePath = getMacBundlePath(process.path, ".app");
      if (bundlePath) {
        return { fileIcon: bundlePath };
      }
    }
    return "/System/Library/CoreServices/CoreTypes.bundle/Contents/Resources/ExecutableBinaryIcon.icns";
  }

  if (isWindows) {
    if (process.type === "app" || process.type === "aggregatedApp") {
      return { fileIcon: process.path };
    }
    return "🖥️";
  }

  return "⚙️";
}

/**
 * Get platform-specific error help for kill and restart actions.
 */
export function getPlatformSpecificErrorHelp(
  action: ProcessAction,
  isForceAction: boolean,
): {
  title: string;
  message?: string;
  helpUrl?: string;
} {
  const actionLabel = action === "restart" ? "Restart" : "Kill";
  const baseFailureMessage =
    action === "restart"
      ? "The process could not be restarted. It may have already exited or require elevated privileges."
      : "The process could not be terminated. It may have already exited or require elevated privileges.";

  if (isMac && isForceAction) {
    return {
      title: `Failed to Force ${actionLabel} Process`,
      message: "Please ensure that touch ID/password prompt is enabled for sudo",
      helpUrl: "https://dev.to/siddhantkcode/enable-touch-id-authentication-for-sudo-on-macos-sonoma-14x-4d28",
    };
  }

  if (isWindows && isForceAction) {
    return {
      title: `Failed to Force ${actionLabel} Process`,
      message: "Administrative privileges may be required. Try running as administrator.",
    };
  }

  return {
    title: `Failed to ${actionLabel} Process`,
    message: baseFailureMessage,
  };
}

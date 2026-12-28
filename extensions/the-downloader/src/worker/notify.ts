import { execFile } from "node:child_process";
import path from "node:path";

// Raycast's own toast is gone by the time a background download ends, so the worker says so through the system.
// The message and title travel beside the script (as arguments on macOS, in the environment on Windows), never inside
// its text, so a title can run neither as AppleScript nor as PowerShell.

const NOTIFY_TIMEOUT_MS = 5_000;
/** PowerShell takes about a second to start, more on a busy PC. */
const NOTIFY_WINDOWS_TIMEOUT_MS = 20_000;

/**
 * Shown under Raycast's name and icon, which a click opens. The text is added as text nodes: no character of a title
 * is markup. Without Raycast in the Start menu it comes from Windows PowerShell.
 */
const WINDOWS_SCRIPT = `
$ErrorActionPreference = 'Stop'
[void][Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
$app = (Get-StartApps | Where-Object { $_.Name -eq 'Raycast' } | Select-Object -First 1).AppID
if (-not $app) { $app = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe' }
$xml = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02)
$lines = $xml.GetElementsByTagName('text')
[void]$lines.Item(0).AppendChild($xml.CreateTextNode($env:DOWNLOADER_NOTIFY_TITLE))
[void]$lines.Item(1).AppendChild($xml.CreateTextNode($env:DOWNLOADER_NOTIFY_TEXT))
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($app).Show((New-Object Windows.UI.Notifications.ToastNotification $xml))
`;

/** The characters XML can't hold, which would fail the whole notification. */
// eslint-disable-next-line no-control-regex
const NOT_XML = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g;

/** What posts the notification on this system; undefined where there is nothing for it. */
export function notifyCommand(
  title: string,
  message: string,
  platform: string = process.platform,
): { file: string; args: string[]; env?: Record<string, string>; timeoutMs: number } | undefined {
  if (platform === "darwin") {
    return {
      file: "/usr/bin/osascript",
      args: [
        ...["-e", "on run argv"],
        ...["-e", "display notification (item 1 of argv) with title (item 2 of argv)"],
        ...["-e", "end run"],
        message,
        title,
      ],
      timeoutMs: NOTIFY_TIMEOUT_MS,
    };
  }
  if (platform !== "win32") return undefined;
  const root = process.env.SystemRoot ?? "C:\\Windows";
  return {
    file: path.win32.join(root, "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
    args: ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", WINDOWS_SCRIPT],
    env: {
      DOWNLOADER_NOTIFY_TITLE: title.replace(NOT_XML, ""),
      DOWNLOADER_NOTIFY_TEXT: message.replace(NOT_XML, ""),
    },
    timeoutMs: NOTIFY_WINDOWS_TIMEOUT_MS,
  };
}

/** A system notification; resolves without doing anything where there is none. Never rejects. */
export function notify(title: string, message: string): Promise<void> {
  const command = notifyCommand(title, message);
  if (!command) return Promise.resolve();
  return new Promise((resolve) => {
    try {
      execFile(
        command.file,
        command.args,
        { timeout: command.timeoutMs, windowsHide: true, env: { ...process.env, ...command.env } },
        () => resolve(),
      );
    } catch {
      resolve();
    }
  });
}

import { spawn } from "node:child_process";
import { win32 } from "node:path";

// FileShare.None keeps the file exclusive until the handle closes, even if the owner is suspended.
const script = `
$ErrorActionPreference = 'Stop'
try {
  $guard = [System.IO.File]::Open($env:LUXAFOR_GUARD_FILE, 'OpenOrCreate', 'ReadWrite', 'None')
} catch {
  $cause = $_.Exception.GetBaseException()
  if ($cause -is [System.IO.IOException] -and ($cause.HResult -band 0xffff) -eq 32) { exit 75 }
  exit 1
}
try {
  [Console]::WriteLine('locked')
  [void][Console]::OpenStandardInput().ReadByte()
} finally {
  $guard.Dispose()
}
`;

export function spawnWindowsGuard(file: string) {
  const root = process.env.SystemRoot;
  if (!root || !win32.isAbsolute(root) || win32.parse(root).root.length === 1)
    throw new Error("Request guard unavailable");
  return spawn(
    win32.join(root, "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
    ["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")],
    {
      env: { ...process.env, LUXAFOR_GUARD_FILE: file },
      windowsHide: true,
      stdio: ["pipe", "pipe", "ignore"],
    },
  );
}

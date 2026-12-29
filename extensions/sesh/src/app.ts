import { getPreferenceValues } from "@raycast/api";
import { runPowerShellScript } from "@raycast/utils";
import { isWindows, run } from "./env";

// PowerShell single-quoted string; PowerShell also treats ‘ ’ ‚ ‛ as single quotes
const quote = (value: string) => `'${value.replace(/['\u2018\u2019\u201A\u201B]/g, "$&$&")}'`;

export async function openApp() {
  const { openWithApp } = getPreferenceValues<Preferences>();
  if (!openWithApp) {
    throw new Error("No app selected");
  }
  if (isWindows) {
    const launchTarget = openWithApp.windowsAppId ? `shell:AppsFolder\\${openWithApp.windowsAppId}` : openWithApp.path;
    // Start menu apps can be shortcuts named unlike their exe (Rex.lnk opens rexapp.exe).
    // Installer and Store shortcuts have no target, so those are just started.
    // AppActivate fails on a minimized window, so that one is restored and activated again. UI Automation
    // ships with Windows, so nothing is compiled. A second failure means Windows refused focus
    await runPowerShellScript(`
      $shell = New-Object -ComObject WScript.Shell
      $appPath = ${quote(openWithApp.path)}
      if ($appPath -like '*.lnk') { $appPath = $shell.CreateShortcut($appPath).TargetPath }
      $processName = [IO.Path]::GetFileNameWithoutExtension($appPath)
      $runningApp = if ($processName) { Get-Process -Name $processName -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0 | Select-Object -First 1 }
      if (-not $runningApp) { Start-Process ${quote(launchTarget)}; exit 0 }
      if ($shell.AppActivate($runningApp.Id)) { exit 0 }
      Add-Type -AssemblyName UIAutomationClient
      $windowPattern = [Windows.Automation.AutomationElement]::FromHandle($runningApp.MainWindowHandle).GetCurrentPattern([Windows.Automation.WindowPattern]::Pattern)
      if ($windowPattern.Current.WindowVisualState -eq 'Minimized') { $windowPattern.SetWindowVisualState('Normal') }
      if (-not $shell.AppActivate($runningApp.Id)) { [Console]::Error.WriteLine(${quote(`Couldn't bring ${openWithApp.name} to the front`)}); exit 1 }
    `);
    return;
  }
  await new Promise<void>((resolve, reject) => {
    run("open", ["-a", openWithApp.name], (error, _, stderr) => {
      if (error || stderr) return reject(error?.message ?? stderr);
      return resolve();
    });
  });
}

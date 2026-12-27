import { execFile, spawn } from "child_process";
import { pathToFileURL } from "url";
import { promisify } from "util";
import { getAppExecutablePath } from "./appUtils";

// Edge has no AppleScript equivalent on Windows, so tabs are reached through UI Automation. The raw view is needed
// because the default (control) view hides the tabs of minimized windows.
const UI_AUTOMATION_SCRIPT = `
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$automation = [System.Windows.Automation.AutomationElement]
$scope = [System.Windows.Automation.TreeScope]
$pattern = [System.Windows.Automation.SelectionItemPattern]::Pattern
$edgeIds = @(Get-Process msedge -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $env:EDGE_PATH } | ForEach-Object { $_.Id })
$isWindow = New-Object System.Windows.Automation.PropertyCondition($automation::ClassNameProperty, 'Chrome_WidgetWin_1')
$isTab = New-Object System.Windows.Automation.PropertyCondition($automation::ClassNameProperty, 'EdgeTab')
$windows = @($automation::RootElement.FindAll($scope::Children, $isWindow) | Where-Object { $edgeIds -contains $_.Current.ProcessId })
$request = New-Object System.Windows.Automation.CacheRequest
$request.TreeFilter = [System.Windows.Automation.Automation]::RawViewCondition
$activation = $request.Activate()
`;

// Windows are enumerated front to back, so the first address bar belongs to the topmost Edge window.
const ACTIVE_TAB_URL_SCRIPT = `${UI_AUTOMATION_SCRIPT}
$isAddressBar = New-Object System.Windows.Automation.PropertyCondition($automation::ClassNameProperty, 'OmniboxViewViews')
foreach ($window in $windows) {
  $addressBar = $window.FindFirst($scope::Descendants, $isAddressBar)
  if ($addressBar) {
    $addressBar.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value
    exit
  }
}
`;

const ACTIVATE_TAB_SCRIPT = `${UI_AUTOMATION_SCRIPT}
$title = $env:EDGE_TAB_TITLE
$tabs = @(foreach ($window in $windows) {
  foreach ($tab in $window.FindAll($scope::Descendants, $isTab)) {
    [pscustomobject]@{ Name = $tab.Current.Name; Tab = $tab; Handle = [IntPtr]$window.Current.NativeWindowHandle }
  }
})
$match = $tabs | Where-Object { $_.Name -ceq $title } | Select-Object -First 1
# Edge appends states such as "Sleeping" or "Audio playing" to the tab name
if (!$match) { $match = $tabs | Where-Object { $_.Name.StartsWith($title, 'Ordinal') } | Select-Object -First 1 }
if (!$match) { 'not-found'; exit }
Add-Type -Namespace Raycast -Name User32 -MemberDefinition '
[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr window);
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr window, int command);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr window);'
$match.Tab.GetCurrentPattern($pattern).Select()
if ([Raycast.User32]::IsIconic($match.Handle)) { [void][Raycast.User32]::ShowWindow($match.Handle, 9) }
[void][Raycast.User32]::SetForegroundWindow($match.Handle)
'ok'
`;

// Not runPowerShellScript from @raycast/utils: it cannot pass values such as tab titles without interpolating them
async function runScript(script: string, env: Record<string, string> = {}): Promise<string> {
  const { stdout } = await promisify(execFile)(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")],
    { env: { ...process.env, EDGE_PATH: getAppExecutablePath(), ...env }, timeout: 10_000, windowsHide: true },
  );
  return stdout.trim();
}

export async function getActiveWindowsTabUrl(): Promise<string> {
  const address = await runScript(ACTIVE_TAB_URL_SCRIPT);
  if (!address) {
    throw new Error("No active tab with a URL found in Microsoft Edge");
  }
  // The address bar omits the scheme of local files and may omit "http://"
  if (/^[a-z]:[\\/]/i.test(address)) return pathToFileURL(address).href;
  return /^[a-z][a-z\d+.-]*:(?!\d)/i.test(address) ? address : `http://${address}`;
}

export async function activateWindowsTab(title: string): Promise<void> {
  if ((await runScript(ACTIVATE_TAB_SCRIPT, { EDGE_TAB_TITLE: title.trim() })) !== "ok") {
    throw new Error("The tab was not found in Microsoft Edge");
  }
}

export function launchWindowsEdge(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const edge = spawn(getAppExecutablePath(), args, { detached: true, stdio: "ignore" });
    edge.once("error", reject);
    edge.once("spawn", () => {
      edge.unref();
      resolve();
    });
  });
}

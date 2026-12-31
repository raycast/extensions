import { execFile, spawn } from "child_process";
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

// Reads the URL of the loaded page, not the address bar, which may hold unsubmitted text and omits the scheme. Windows
// are enumerated front to back, so the first one with an address bar is the topmost Edge window. Its title starts with
// the title of the active tab. Edge fills in the page URL only after the first request, hence the retries.
const ACTIVE_TAB_URL_SCRIPT = `${UI_AUTOMATION_SCRIPT}
$isAddressBar = New-Object System.Windows.Automation.PropertyCondition($automation::ClassNameProperty, 'OmniboxViewViews')
$isPage = New-Object System.Windows.Automation.PropertyCondition($automation::AutomationIdProperty, 'RootWebArea')
$urlProperty = [System.Windows.Automation.ValuePattern]::ValueProperty
$window = $windows | Where-Object { $_.FindFirst($scope::Descendants, $isAddressBar) } | Select-Object -First 1
for ($try = 0; $window -and $try -lt 20; $try++) {
  $pages = @($window.FindAll($scope::Descendants, $isPage) | ForEach-Object {
    [pscustomobject]@{ Name = $_.Current.Name; Url = $_.GetCurrentPropertyValue($urlProperty) }
  })
  # The PDF viewer is an extension page with the title of the tab, inside an untitled page with the URL of the file
  $page = $pages | Where-Object {
    $_.Name -and $window.Current.Name.StartsWith($_.Name, 'Ordinal') -and !$_.Url.StartsWith('chrome-extension:')
  } | Select-Object -First 1
  if (!$page) { $page = $pages | Select-Object -First 1 }
  if ($page.Url) { $page.Url; exit }
  Start-Sleep -Milliseconds 150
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
# Edge appends localized states to the tab name, e.g. "Title - Sleeping", separated by a dash or colon in all languages
if (!$match) {
  $longerTitles = @($env:EDGE_LONGER_TITLES -split "\`n" | Where-Object { $_ })
  $match = $tabs | Where-Object {
    $name = $_.Name
    $name.StartsWith($title, 'Ordinal') -and $name.Substring($title.Length) -match '^\\s*[-\\u2013\\u2014:]' -and
      !($longerTitles | Where-Object { $name.StartsWith($_, 'Ordinal') })
  } | Select-Object -First 1
}
if (!$match) { 'not-found'; exit }
Add-Type -Namespace Raycast -Name User32 -MemberDefinition '
[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr window);
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr window, int command);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr window);'
$match.Tab.GetCurrentPattern($pattern).Select()
if ([Raycast.User32]::IsIconic($match.Handle)) { [void][Raycast.User32]::ShowWindow($match.Handle, 9) }
if ([Raycast.User32]::SetForegroundWindow($match.Handle)) { 'ok' } else { 'not-focused' }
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
  const url = await runScript(ACTIVE_TAB_URL_SCRIPT);
  if (!url) {
    throw new Error("No active tab with a URL found in Microsoft Edge");
  }
  return url;
}

export async function activateWindowsTab(tabTitle: string, openTabTitles: string[]): Promise<void> {
  const title = tabTitle.trim();
  // Tabs that only share the beginning of their title, e.g. "GitHub - Issues" when looking for "GitHub"
  const longerTitles = openTabTitles.map((t) => t.trim()).filter((t) => t !== title && t.startsWith(title));
  const result = await runScript(ACTIVATE_TAB_SCRIPT, {
    EDGE_TAB_TITLE: title,
    EDGE_LONGER_TITLES: longerTitles.join("\n"),
  });
  if (result === "not-focused") {
    throw new Error("The tab was selected, but Windows did not bring Microsoft Edge to the front");
  }
  if (result !== "ok") {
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

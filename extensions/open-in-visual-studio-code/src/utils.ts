import { runAppleScript, runPowerShellScript } from "@raycast/utils";

export const isMac = process.platform === "darwin";

export const getSelectedFinderWindow = async (): Promise<string> => {
  const appleScript = `
  if application "Finder" is running and frontmost of application "Finder" then
    tell app "Finder"
      set finderWindow to window 1
      set finderWindowPath to (POSIX path of (target of finderWindow as alias))
      return finderWindowPath
    end tell
  else 
    error "Could not get the selected Finder window"
  end if
 `;

  try {
    const result = await runAppleScript(appleScript);
    return result.trim();
  } catch {
    throw new Error("Could not get the selected Finder window");
  }
};

// Shell.Application lists File Explorer tabs in the order they were opened, so UI Automation is used to find the
// window in front, and its title to find the visible tab. Without UTF-8 output, non-ASCII paths come back garbled.
const frontExplorerTabScript = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$tabs = @((New-Object -ComObject Shell.Application).Windows() | Where-Object { $_.Document.Folder })
$isExplorer = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ClassNameProperty, 'CabinetWClass')
$front = [System.Windows.Automation.AutomationElement]::RootElement.FindFirst('Children', $isExplorer)
if ($front) { $tabs = @($tabs | Where-Object { $_.HWND -eq $front.Current.NativeWindowHandle }) }
$tab = $tabs | Where-Object { $front -and ($front.Current.Name.StartsWith($_.LocationName) -or $front.Current.Name.StartsWith($_.Document.Folder.Self.Path)) } | Select-Object -First 1
if (-not $tab) { $tab = $tabs | Select-Object -First 1 }
`;

export const getSelectedFileExplorerItems = async () => {
  const rawOutput = await runPowerShellScript(`${frontExplorerTabScript}
if ($tab) { $tab.Document.SelectedItems() | ForEach-Object { $_.Path } }
`);

  return rawOutput
    .split(/\r?\n/)
    .filter((line) => line.trim() !== "")
    .map((path) => ({ path }));
};

export const getCurrentExplorerPath = async () => {
  const path = await runPowerShellScript(`${frontExplorerTabScript}
if ($tab -and $tab.Document.Folder.Self.IsFileSystem) { $tab.Document.Folder.Self.Path }
`);

  return path.trim();
};

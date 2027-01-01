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

// Tabs share the Explorer window's HWND. IShellBrowser inherits IOleWindow, whose GetWindow returns the tab's own HWND.
const explorerTabType = `
using System;
using System.Runtime.InteropServices;

public static class ExplorerTab {
    [ComImport, Guid("6D5140C1-7436-11CE-8034-00AA006009FA"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IServiceProvider {
        [return: MarshalAs(UnmanagedType.Interface)]
        IShellBrowser QueryService(ref Guid service, ref Guid iid);
    }

    [ComImport, Guid("000214E2-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IShellBrowser {
        IntPtr GetWindow();
    }

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string className, string title);

    public static IntPtr GetActiveHandle(IntPtr window) {
        // Explorer keeps the active tab first in child window Z order, even when several tabs report Visible.
        return FindWindowEx(window, IntPtr.Zero, "ShellTabWindowClass", null);
    }

    public static IntPtr GetHandle(object tab) {
        var topLevelBrowser = new Guid("4C96BE40-915C-11CF-99D3-00AA004AE837");
        var iid = typeof(IShellBrowser).GUID;
        return ((IServiceProvider)tab).QueryService(ref topLevelBrowser, ref iid).GetWindow();
    }
}
`;

const frontExplorerTabScript = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$isExplorer = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ClassNameProperty, 'CabinetWClass')
$front = [System.Windows.Automation.AutomationElement]::RootElement.FindFirst('Children', $isExplorer)
if ($front) {
  $hwnd = $front.Current.NativeWindowHandle
  $tabs = @((New-Object -ComObject Shell.Application).Windows() | Where-Object { $_.HWND -eq $hwnd })
  if ($tabs.Count -gt 1) {
    Add-Type -TypeDefinition '${explorerTabType}'
    $active = [ExplorerTab]::GetActiveHandle([IntPtr]$hwnd)
    $tabs = @($tabs | Where-Object { $active -ne [IntPtr]::Zero -and [ExplorerTab]::GetHandle($_) -eq $active })
  }
  if ($tabs.Count -eq 1) { $tab = $tabs[0] }
}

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

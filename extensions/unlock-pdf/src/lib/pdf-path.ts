import { getSelectedFinderItems } from "@raycast/api";
import { runAppleScript } from "@raycast/utils";
import { execFile } from "child_process";
import path from "path";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

function isPdfPath(filePath: string): boolean {
  return filePath.toLowerCase().endsWith(".pdf");
}

async function pickPdfsFromMacOSDialog(): Promise<string[]> {
  try {
    const filePaths = await runAppleScript(`
      set chosenFiles to choose file with multiple selections allowed
      set output to ""
      repeat with chosenFile in chosenFiles
        set output to output & (POSIX path of chosenFile) & linefeed
      end repeat
      return output
    `);
    return filePaths
      .split("\n")
      .map((filePath) => filePath.trim())
      .filter((filePath) => filePath.length > 0 && isPdfPath(filePath));
  } catch (error) {
    if (error instanceof Error && /(-128|user cancel)/i.test(error.message)) return [];
    throw error;
  }
}

async function pickPdfsFromWindowsDialog(): Promise<string[]> {
  const script = `
    $ErrorActionPreference = 'Stop'
    [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding
    Add-Type -AssemblyName System.Windows.Forms
    $dialog = New-Object System.Windows.Forms.OpenFileDialog
    $dialog.Title = 'Select PDFs to unlock'
    $dialog.Filter = 'PDF files (*.pdf)|*.pdf'
    $dialog.Multiselect = $true
    try {
      if ($dialog.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
        ConvertTo-Json -InputObject @($dialog.FileNames) -Compress
      } else {
        '[]'
      }
    } finally {
      $dialog.Dispose()
    }
  `;
  const powershellPath = path.win32.join(
    process.env.SystemRoot ?? "C:\\Windows",
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
  const { stdout } = await execFileAsync(
    powershellPath,
    ["-NoProfile", "-NonInteractive", "-STA", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")],
    { windowsHide: true },
  );
  const paths: unknown = JSON.parse(stdout.trim());
  if (!Array.isArray(paths) || !paths.every((item) => typeof item === "string")) {
    throw new Error("Could not read the selected PDF files");
  }
  return paths.filter(isPdfPath);
}

export async function resolvePdfPaths(): Promise<string[]> {
  if (process.platform === "win32") return pickPdfsFromWindowsDialog();

  let selectedItems: Awaited<ReturnType<typeof getSelectedFinderItems>> = [];
  try {
    selectedItems = await getSelectedFinderItems();
  } catch {
    // Finder may no longer be frontmost after Raycast is opened. In that case,
    // fall back to the file picker below.
    selectedItems = [];
  }
  const selectedPdfs = selectedItems.filter((item) => isPdfPath(item.path));

  if (selectedPdfs.length > 0) {
    return selectedPdfs.map((item) => item.path);
  }

  if (selectedItems.length > 0) {
    return [];
  }

  if (process.platform === "darwin") {
    return pickPdfsFromMacOSDialog();
  }

  throw new Error("Unlock PDF supports macOS and Windows");
}

import {
  Clipboard,
  getPreferenceValues,
  launchCommand,
  LaunchType,
  openExtensionPreferences,
  Toast,
  showToast,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import path from "path";
import { DEFAULT_OUTPUT_SUFFIX, getOutputPath } from "./lib/output-path";
import { getPasswords, type SavedPassword } from "./lib/passwords";
import { resolvePdfPaths } from "./lib/pdf-path";
import { isPdfEncrypted, PdfPasswordRequiredError, unlockPdf } from "./lib/qpdf";
import { getQpdfInstallInfo, QpdfNotFoundError, resolveQpdfPath } from "./lib/qpdf-path";

export default async function main() {
  let savedPasswords: SavedPassword[];
  try {
    savedPasswords = await getPasswords();
  } catch (error) {
    await showFailureToast(error, { title: "Could not load saved passwords" });
    return;
  }
  const passwords = savedPasswords.map((entry) => entry.password);

  let qpdfPath: string;
  let outputSuffix: string;
  try {
    const preferences = getPreferenceValues<{ qpdfPath?: string; outputSuffix?: string }>();
    outputSuffix = preferences.outputSuffix ?? DEFAULT_OUTPUT_SUFFIX;
    qpdfPath = await resolveQpdfPath(preferences.qpdfPath);
  } catch (error) {
    const customPathFailed = error instanceof QpdfNotFoundError && error.isCustomPath;
    const { command } = getQpdfInstallInfo();
    await showToast({
      style: Toast.Style.Failure,
      title: customPathFailed ? "Invalid QPDF Path" : "qpdf Not Found",
      message: customPathFailed
        ? "Update QPDF Path in extension preferences, or leave it blank for automatic detection"
        : `Install with: ${command}`,
      primaryAction: {
        title: customPathFailed ? "Open Preferences" : "Copy Install Command",
        onAction: customPathFailed ? openExtensionPreferences : () => Clipboard.copy(command),
      },
      secondaryAction: {
        title: customPathFailed ? "Copy Install Command" : "Set QPDF Path",
        onAction: customPathFailed ? () => Clipboard.copy(command) : openExtensionPreferences,
      },
    });
    return;
  }

  let pdfPaths: string[];
  try {
    pdfPaths = await resolvePdfPaths();
  } catch (error) {
    await showFailureToast(error, { title: "No PDF selected" });
    return;
  }

  if (pdfPaths.length === 0) {
    await showToast({
      style: Toast.Style.Success,
      title: "No PDFs selected",
      message: "Select PDF files and run Unlock PDF again",
    });
    return;
  }

  const toast = await showToast({
    style: Toast.Style.Animated,
    title: `Unlocking ${pdfPaths.length} PDF${pdfPaths.length === 1 ? "" : "s"}...`,
  });
  const unlocked: string[] = [];
  const skipped: string[] = [];
  const failed: string[] = [];
  let needsPassword = 0;

  for (const pdfPath of pdfPaths) {
    try {
      if (!(await isPdfEncrypted(pdfPath, qpdfPath))) {
        skipped.push(path.basename(pdfPath));
        continue;
      }

      const outputPath = getOutputPath(pdfPath, outputSuffix);
      const passwordIndex = await unlockPdf(pdfPath, outputPath, passwords, qpdfPath);
      const passwordName = passwordIndex === undefined ? "No password needed" : savedPasswords[passwordIndex].name;
      unlocked.push(`${path.basename(pdfPath)} (${passwordName})`);
    } catch (error) {
      if (passwords.length === 0 && error instanceof PdfPasswordRequiredError) {
        needsPassword++;
        failed.push(`${path.basename(pdfPath)} requires a password`);
      } else {
        failed.push(`${path.basename(pdfPath)}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }

  const summary = `${unlocked.length} unlocked, ${skipped.length} already unlocked`;
  if (failed.length > 0) {
    toast.style = unlocked.length > 0 ? Toast.Style.Success : Toast.Style.Failure;
    toast.title = unlocked.length > 0 ? "Some PDFs unlocked" : "Could not unlock PDFs";
    toast.message = [...unlocked, `${summary}, ${failed.length} failed. ${failed[0]}`].join(" • ");
    if (needsPassword > 0) {
      toast.primaryAction = {
        title: "Add Password",
        onAction: () =>
          launchCommand({ name: "list-passwords", type: LaunchType.UserInitiated, context: { action: "add" } }),
      };
      if (needsPassword === pdfPaths.length) {
        toast.title = needsPassword === 1 ? "This PDF Requires a Password" : "These PDFs Require Passwords";
        toast.message = "Save a PDF password, then run Unlock PDF again";
      }
    }
  } else {
    toast.style = Toast.Style.Success;
    toast.title = "PDFs processed";
    toast.message = [...unlocked, summary].join(" • ");
  }
}

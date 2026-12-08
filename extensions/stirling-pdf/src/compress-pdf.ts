import { getPreferenceValues, showToast, Toast } from "@raycast/api";
import { getSelectedFiles, PDF_EXTENSIONS } from "./lib/finder";
import { FILE_MANAGER } from "./lib/platform";
import { runRequests } from "./lib/run";
import { compress } from "./lib/tools";

export default async function Command() {
  const files = await getSelectedFiles(PDF_EXTENSIONS);
  if (files.length === 0) {
    await showToast({
      style: Toast.Style.Failure,
      title: "No PDF selected",
      message: `Select one or more PDF files in ${FILE_MANAGER}, then run the command again.`,
    });
    return;
  }
  const { optimizeLevel } = getPreferenceValues<Preferences.CompressPdf>();
  const level = Number(optimizeLevel ?? 5);
  await runRequests(
    "Compressing PDF",
    files.map((file) => compress(file, level)),
  );
}

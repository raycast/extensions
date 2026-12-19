import { closeMainWindow, open, showToast, Toast } from "@raycast/api";
import { findTrawler, showNotInstalled } from "./trawler";

export default async function Command() {
  const trawler = await findTrawler();
  if (!trawler) {
    await showNotInstalled();
    return;
  }
  try {
    await open(trawler.path);
    await closeMainWindow();
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not open Trawler",
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

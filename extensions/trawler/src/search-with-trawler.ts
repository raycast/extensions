import { closeMainWindow, LaunchProps, open, showToast, Toast } from "@raycast/api";
import { findTrawler, searchLink, showNotInstalled } from "./trawler";

export default async function Command(props: LaunchProps<{ arguments: Arguments.SearchWithTrawler }>) {
  const query = props.arguments.query.trim();
  const trawler = await findTrawler();
  if (!trawler) {
    await showNotInstalled();
    return;
  }
  try {
    if (query) {
      await open(searchLink(query), trawler);
    } else {
      await open(trawler.path);
    }
    await closeMainWindow();
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not open Trawler",
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

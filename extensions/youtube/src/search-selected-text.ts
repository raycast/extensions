import { closeMainWindow } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { openSearch, selectedQuery } from "./lib/browser-search";

export default async function Command() {
  try {
    await openSearch(await selectedQuery());
    await closeMainWindow();
  } catch (error) {
    await showFailureToast(error, { title: "Could not search YouTube" });
  }
}

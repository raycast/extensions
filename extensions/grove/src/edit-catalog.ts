import { closeMainWindow, showToast, Toast } from "@raycast/api";
import { errorText, openConfigFile } from "./ui/grove";

/** Opens grove.json (writing the default one first on first run). Changes apply the next time Grove opens. */
export default async function EditCatalogCommand() {
  try {
    await openConfigFile();
    await closeMainWindow();
  } catch (error) {
    await showToast({ style: Toast.Style.Failure, title: "Could not open grove.json", message: errorText(error) });
  }
}

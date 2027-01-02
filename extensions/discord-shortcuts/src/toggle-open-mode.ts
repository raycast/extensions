import { showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { toggleOpenMode } from "./launcher";

export default async function Command() {
  let next;
  try {
    next = await toggleOpenMode();
  } catch (error) {
    await showFailureToast(error, { title: "Could Not Switch Open Mode" });
    return;
  }

  await showHUD(next === "app" ? "Discord Shortcuts: Desktop App" : "Discord Shortcuts: Web Browser");
}

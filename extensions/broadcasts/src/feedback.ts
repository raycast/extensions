import { showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

export async function command(action: () => Promise<string>) {
  try {
    await showHUD(await action());
  } catch (error) {
    await showFailureToast(error, { title: "Broadcasts" });
  }
}

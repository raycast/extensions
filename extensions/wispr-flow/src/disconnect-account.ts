import { showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { signOut } from "./mcp/auth";

export default async function Command() {
  try {
    await signOut();
    await showHUD("Signed out of the Wispr Flow account connection");
  } catch (error) {
    await showFailureToast(error, { title: "Could not disconnect Wispr Flow" });
  }
}

import { showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { disconnect } from "./auth";
export default async function signOut() {
  try {
    await disconnect();
  } catch (error) {
    await showFailureToast(error, { title: "Could not sign out of Inalia. Try again." });
    return;
  }
  await showHUD("Signed out of Inalia on this Mac");
}

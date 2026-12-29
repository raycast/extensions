import { showHUD } from "@raycast/api";
import { signOut } from "./auth";
export default async function SignOut() {
  try {
    await signOut();
  } catch {
    await showHUD(
      "Couldn’t sign out. Disconnect Raycast in Mocha Connections.",
    );
    return;
  }
  await showHUD("Signed out of Mocha on this Mac");
}

import { showHUD } from "@raycast/api";
import { signOut } from "./auth";
export default async function SignOut() {
  await signOut();
  await showHUD("Signed out of Mocha on this Mac");
}

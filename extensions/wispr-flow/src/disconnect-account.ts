import { showHUD } from "@raycast/api";
import { signOut } from "./mcp/auth";

export default async function Command() {
  await signOut();
  await showHUD("Signed out of the Wispr Flow account connection");
}

import { showHUD } from "@raycast/api";
import { disconnect } from "./auth";
export default async function signOut() {
  await disconnect();
  await showHUD("Signed out of Inalia on this Mac");
}

import { showHUD } from "@raycast/api";
import * as bloop from "./lib/bloop";

/** Asks every account for new mail now. */
export default async function CheckMail() {
  try {
    await bloop.sync();
    await showHUD("Checking for new mail…");
  } catch (error) {
    await showHUD(`Couldn't check: ${error instanceof Error ? error.message : error}`);
  }
}

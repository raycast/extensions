import { closeMainWindow, showHUD } from "@raycast/api";
import * as bloop from "./lib/bloop";

export default async function OpenBloop() {
  try {
    await bloop.openBloop();
    await closeMainWindow();
  } catch (error) {
    await showHUD(`Couldn't open Bloop.email: ${error instanceof Error ? error.message : error}`);
  }
}

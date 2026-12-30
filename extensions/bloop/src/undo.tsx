import { showHUD } from "@raycast/api";
import * as bloop from "./lib/bloop";

/** Takes back the last archive, move, label or other change made from Raycast. */
export default async function Undo() {
  try {
    await showHUD(await bloop.undo());
  } catch (error) {
    await showHUD(error instanceof Error ? error.message : String(error));
  }
}

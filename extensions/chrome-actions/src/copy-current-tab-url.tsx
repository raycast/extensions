import { showHUD } from "@raycast/api";
import { copyTabUrl } from "./actions/tab-actions";

export default async function Command() {
  try {
    await showHUD(await copyTabUrl());
  } catch (error) {
    await showHUD(`❌ ${error instanceof Error ? error.message : "Failed copying current tab URL"}`);
  }
}

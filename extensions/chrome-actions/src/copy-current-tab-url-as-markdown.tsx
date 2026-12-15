import { showHUD } from "@raycast/api";
import { copyTabUrlAsMarkdown } from "./actions/tab-actions";

export default async function Command() {
  try {
    await showHUD(await copyTabUrlAsMarkdown());
  } catch (error) {
    await showHUD(`❌ ${error instanceof Error ? error.message : "Failed copying current tab URL as Markdown"}`);
  }
}

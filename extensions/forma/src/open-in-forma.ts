import { showHUD } from "@raycast/api";
import { runWithSelection } from "./lib/forma";

export default async function Command() {
  if (await runWithSelection("open")) {
    await showHUD("Added to Forma");
  }
}

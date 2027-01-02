import { showHUD } from "@raycast/api";
import { showFailure, toggleFrontApp } from "./feedback";
import { lull } from "./lull";

export default async function Command() {
  try {
    const message = await toggleFrontApp(lull);
    if (message) await showHUD(message);
  } catch (error) {
    await showFailure(error);
  }
}

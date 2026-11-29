import { showHUD } from "@raycast/api";
import { buildFormaUrl, openInForma } from "./lib/forma";

export default async function Command() {
  if (await openInForma(buildFormaUrl("dropzone"))) {
    await showHUD("Toggled Drop Zone");
  }
}

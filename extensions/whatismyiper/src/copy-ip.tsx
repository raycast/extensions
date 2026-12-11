import { Clipboard, showHUD } from "@raycast/api";
import { myIpText } from "./api";
import { showApiError } from "./errors";

export default async function Command() {
  try {
    const ip = await myIpText();
    await Clipboard.copy(ip);
    await showHUD(`Copied ${ip}`);
  } catch (error) {
    await showApiError(error, "Could not get your IP address");
  }
}

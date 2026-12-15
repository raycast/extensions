import { Clipboard } from "@raycast/api";
import { cleanLink } from "./orb";
import { answer } from "./run";

export default async function Command() {
  await answer<{ url: string }>(cleanLink, async (tab) => {
    if (!tab.url) throw new Error("The front tab has no address");
    await Clipboard.copy(tab.url);
    return "Copied clean link";
  });
}

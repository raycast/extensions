import { closeMainWindow } from "@raycast/api";
import { openInstagramLink } from "./browser";
import { inboxUrl } from "./instagram";

export default async function Command() {
  if (await openInstagramLink(inboxUrl)) await closeMainWindow();
}

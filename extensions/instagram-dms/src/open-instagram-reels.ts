import { closeMainWindow } from "@raycast/api";
import { openInstagramLink } from "./browser";
import { reelsUrl } from "./instagram";

export default async function Command() {
  if (await openInstagramLink(reelsUrl)) await closeMainWindow();
}

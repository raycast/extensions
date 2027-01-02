import { closeMainWindow } from "@raycast/api";
import { openInstagramLink } from "./browser";
import { exploreUrl } from "./instagram";

export default async function Command() {
  if (await openInstagramLink(exploreUrl)) await closeMainWindow();
}

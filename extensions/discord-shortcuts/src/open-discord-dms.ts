import { closeMainWindow } from "@raycast/api";
import { dmsAppUrl, dmsWebUrl } from "./discord";
import { openDiscordDestination } from "./launcher";

export default async function Command() {
  if (await openDiscordDestination(dmsAppUrl, dmsWebUrl)) {
    await closeMainWindow();
  }
}

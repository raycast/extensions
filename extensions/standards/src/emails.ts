import { closeMainWindow } from "@raycast/api";
import { openApp } from "./lib";

export default async function Command() {
  await openApp("/emails");
  await closeMainWindow();
}

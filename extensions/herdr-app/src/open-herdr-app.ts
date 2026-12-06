import { closeMainWindow } from "@raycast/api";
import { client, perform } from "./lib/runtime";

export default async function Command() {
  if (await perform("Opening Herdr App", () => client().open())) await closeMainWindow();
}

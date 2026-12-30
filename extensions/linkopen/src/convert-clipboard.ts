import { Clipboard } from "@raycast/api";
import { convertText } from "./copy-link";

export default async function Command() {
  await convertText(Clipboard.readText(), {
    title: "No app link in the clipboard",
    message: "Copy one first, like obsidian://open",
  });
}

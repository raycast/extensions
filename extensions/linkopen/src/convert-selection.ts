import { getSelectedText } from "@raycast/api";
import { convertText } from "./copy-link";

export default async function Command() {
  await convertText(getSelectedText(), {
    title: "No app link selected",
    message: "Select one first, like obsidian://open",
  });
}

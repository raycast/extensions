import { markdownLink } from "./orb";
import { copyFrontTab } from "./copy";

export default async function Command() {
  await copyFrontTab(markdownLink, "Copied Markdown link");
}

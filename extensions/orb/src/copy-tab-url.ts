import { copyFrontTab } from "./copy";

export default async function Command() {
  await copyFrontTab((tab) => tab.url, "Copied URL");
}

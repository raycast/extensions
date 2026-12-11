import { copyAllTabs, linkList } from "./copy-all-tabs";

export default async function Command() {
  await copyAllTabs(linkList);
}

import { copyAllTabs, urlList } from "./copy-all-tabs";

export default async function Command() {
  await copyAllTabs(urlList);
}

import { copyTabs } from "./util/copy-tabs";

export default async function Command() {
  await copyTabs("window", "link");
}

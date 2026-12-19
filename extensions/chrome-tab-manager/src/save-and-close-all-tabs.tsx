import { saveAndCloseTabs } from "./lib/save-and-close";

export default async function Command() {
  await saveAndCloseTabs({ keepActiveTab: false });
}

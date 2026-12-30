import { duplicateTab } from "./orb";
import { answer } from "./run";

export default async function Command() {
  await answer(duplicateTab, () => "Duplicated tab");
}

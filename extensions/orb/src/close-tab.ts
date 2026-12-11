import { closeTab } from "./orb";
import { answer } from "./run";

export default async function Command() {
  await answer(closeTab, () => "Closed");
}

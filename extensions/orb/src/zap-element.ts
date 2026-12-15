import { zapElement } from "./orb";
import { answer } from "./run";

export default async function Command() {
  await answer(zapElement, () => "Pick an element in Orb");
}

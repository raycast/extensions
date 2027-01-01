import { toggleTweak } from "./orb";
import { answer } from "./run";

export default async function Command() {
  await answer(toggleTweak, () => "Toggled Tweak");
}

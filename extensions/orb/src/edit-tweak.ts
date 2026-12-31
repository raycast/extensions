import { editTweak } from "./orb";
import { answer } from "./run";

export default async function Command() {
  await answer(editTweak, () => "Tweak editor open");
}

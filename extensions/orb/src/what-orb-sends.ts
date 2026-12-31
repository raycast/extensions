import { showWhatOrbSends } from "./orb";
import { answer } from "./run";

export default async function Command() {
  await answer(showWhatOrbSends, () => "What Orb Sends is open");
}

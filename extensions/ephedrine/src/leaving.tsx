import { ask } from "./ephedrine";
import { leavingDone, links } from "./lib";

// On only: opening Raycast to come back has already brought you back, so a
// toggle would pause everything again.
export default async function Command() {
  await ask(links.away("on"), (s) => s.away, leavingDone, "I'm Leaving didn't start");
}

import { showHUD } from "@raycast/api";
import { readStatus, send, statusWhen } from "./ephedrine";
import { leavingResult, links } from "./lib";

// On only: opening Raycast to come back has already brought you back, so a
// toggle would pause everything again.
export default async function Command() {
  const wasRunning = (await readStatus()) !== null;
  if (await send(links.away("on"))) await showHUD(leavingResult(await statusWhen((s) => s.away, wasRunning)));
}

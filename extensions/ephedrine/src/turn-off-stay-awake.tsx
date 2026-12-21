import { showHUD } from "@raycast/api";
import { ensureEphedrine, readStatus, send } from "./ephedrine";
import { links } from "./lib";

export default async function Command() {
  const status = await readStatus();
  if (status?.stayAwake) await send(links.stayAwakeOff, "Stay Awake is off");
  // Nothing to end, and no reason to start Ephedrine for it.
  else if (status || (await ensureEphedrine())) await showHUD("Stay Awake wasn't on");
}

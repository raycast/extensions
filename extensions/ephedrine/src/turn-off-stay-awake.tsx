import { showHUD } from "@raycast/api";
import { ask, ensureEphedrine, readStatus } from "./ephedrine";
import { links } from "./lib";

export default async function Command() {
  const status = await readStatus();
  if (status?.stayAwake) {
    await ask(
      links.stayAwakeOff,
      (s) => s.stayAwake === null,
      () => "Stay Awake is off",
      "Stay Awake didn't turn off",
    );
  }
  // Nothing to end, and no reason to start Ephedrine for it.
  else if (status || (await ensureEphedrine())) await showHUD("Stay Awake wasn't on");
}

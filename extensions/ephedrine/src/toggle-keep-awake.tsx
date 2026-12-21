import { readStatus, send } from "./ephedrine";
import { links } from "./lib";

export default async function Command() {
  const status = await readStatus();
  // Not running means nothing keeps the Mac awake now, so the other way is on.
  if (status?.enabled) await send(links.keepAwake("off"), "Keep awake for agents is off", true);
  else await send(links.keepAwake("on"), "Keeping the Mac awake while agents work");
}

import { deviceForAI, heading, oneOf, orExplain } from "../lib/for-ai";
import { ask, DEVICES } from "../lib/netfox";
import { deviceFields, matches } from "../lib/search";

type Input = {
  /** Words to find in a device's name, maker, model, kind, services, IP or MAC address. Leave it out for every device. */
  search?: string;
  /** Which devices: "all" (the default), "online", "offline", "at-risk" (medium or high risk) or "not-scanned" (risk not known). */
  which?: string;
};

const WHICH = ["all", "online", "offline", "at-risk", "not-scanned"] as const;

/** More than this would fill the conversation with one list. */
const MOST = 100;

/** The devices Netfox knows on the user's network, latest to join first. Read-only: it scans nothing. */
export default async function tool(input: Input) {
  const which = oneOf("which", input.which, WHICH);
  const answer = await orExplain(ask(DEVICES));
  const found = answer.devices
    .filter((device) => {
      if (which === "online") return device.online;
      if (which === "offline") return !device.online;
      if (which === "at-risk") return device.risk === "high" || device.risk === "medium";
      if (which === "not-scanned") return device.risk === null;
      return true;
    })
    .filter((device) => matches(deviceFields(device), input.search ?? ""))
    .sort((a, b) => (b.firstSeen ?? 0) - (a.firstSeen ?? 0));
  return {
    ...heading(answer),
    known: answer.devices.length,
    online: answer.devices.filter((device) => device.online).length,
    neverScanned: answer.devices.filter((device) => device.risk === null).length,
    matching: found.length,
    leftOut: found.length > MOST ? `${found.length - MOST} more match: search for less.` : null,
    devices: found.slice(0, MOST).map((device) => deviceForAI(device, answer.asOf)),
  };
}

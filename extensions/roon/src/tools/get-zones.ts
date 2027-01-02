import { advised, describeZones } from "../ai";
import { withRoonForAI } from "../run";

/** Lists the zones (rooms) with what is playing, the state and the volume. The one with isCurrent is used when no room is named. */
export default async function getZones() {
  return advised(() => withRoonForAI(describeZones));
}

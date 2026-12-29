import { runOnZone } from "./run";

export default () =>
  runOnZone(async (roon, zone) => {
    // Live radio, for example, has none.
    if (zone.is_next_allowed === false) throw new Error("There is no next track");
    await roon.control(zone, "next");
    return "Next Track";
  });

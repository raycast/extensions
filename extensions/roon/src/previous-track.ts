import { runOnZone } from "./run";

export default () =>
  runOnZone(async (roon, zone) => {
    // Live radio, for example, has none.
    if (zone.is_previous_allowed === false) throw new Error("There is no previous track");
    await roon.control(zone, "previous");
    return "Previous Track";
  });

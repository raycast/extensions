import { runOnZone } from "./run";

export default () =>
  runOnZone(async (roon, zone) => {
    await roon.control(zone, "next");
    return "Next Track";
  });

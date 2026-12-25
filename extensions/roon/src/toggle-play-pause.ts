import { runOnZone } from "./run";

export default () =>
  runOnZone(async (roon, zone) => {
    await roon.control(zone, "playpause");
    return zone.state === "playing" ? "Paused" : "Playing";
  });

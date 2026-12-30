import { runOnZone } from "./run";

export default () =>
  runOnZone(async (roon, zone) => {
    if (!zone.is_seek_allowed) throw new Error("This track does not support seeking");
    await roon.seekBy(zone, -15);
    return "Rewound 15 Seconds";
  });

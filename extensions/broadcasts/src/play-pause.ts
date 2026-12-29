import { toggle } from "./broadcasts";
import { command } from "./feedback";

export default function PlayPause() {
  return command(async () => {
    await toggle();
    return "Toggled Broadcasts playback";
  });
}

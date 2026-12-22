import { setVolume } from "./broadcasts";
import { command } from "./feedback";

export default function SetVolume({ arguments: args }: { arguments: { volume: string } }) {
  return command(async () => "Broadcasts volume: " + (await setVolume(args.volume)) + "%");
}

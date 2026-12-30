import { runNoViewCommand } from "./lib/command-feedback";
import { DENON_COMMANDS } from "./lib/format";

export default async function Command() {
  await runNoViewCommand(DENON_COMMANDS.muteOff, "Unmute request sent");
}

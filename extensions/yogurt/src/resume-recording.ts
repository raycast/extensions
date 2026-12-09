import { recordingCommand } from "./lib/recording-command";
export default async function Command() {
  await recordingCommand("resume");
}

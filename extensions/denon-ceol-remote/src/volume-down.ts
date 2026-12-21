import { runVolumeShortcut } from "./lib/command-feedback";

export default async function Command() {
  await runVolumeShortcut(-1);
}

import { stopMacShotRecording } from "./actions";

export default async function Command() {
  await stopMacShotRecording();
}

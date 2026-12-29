import { showHUD } from "@raycast/api";
import { send, sendOrOpen } from "./agent";
import { reportProblem } from "./feedback";

export default async function Command() {
  try {
    const { micLock } = await sendOrOpen();
    const next = await send({ micLock: !micLock });
    await showHUD(next.micLock ? "Mac microphone locked" : "Mac microphone unlocked");
  } catch (error) {
    await reportProblem(error);
  }
}

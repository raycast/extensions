import { toggleMotionCues } from "swift:../swift/motion-cues";
import { report } from "./report";

export default async function Command() {
  await report(() => toggleMotionCues());
}

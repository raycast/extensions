import { sendToFuwa } from "./fuwa";

export default async function Command() {
  await sendToFuwa("capture?mode=selection");
}

import { sendToFuwa } from "./fuwa";

export default async function Command() {
  await sendToFuwa("copy-text?target=last", "Copying text…");
}

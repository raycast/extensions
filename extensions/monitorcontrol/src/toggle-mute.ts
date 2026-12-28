import { runMediaKey } from "./lib/feedback";

export default async function Command() {
  await runMediaKey("mute");
}

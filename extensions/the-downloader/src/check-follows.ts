import { isWorker } from "./lib/worker-file.js";

// Raycast runs this command every few minutes to look at followed channels. The same built file is also what a download
// runs in once it is on its own (see worker-file.ts). Raycast's API isn't there then, so each side is loaded only when
// it is the one that runs, and src/worker must not import it.

if (isWorker()) void import("./worker/main.js");

export default async function Command() {
  const { checkFollowedChannels } = await import("./lib/follow-command.js");
  await checkFollowedChannels();
}

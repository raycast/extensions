import * as bloop from "../lib/bloop";

/** Undoes the last change made to emails from Raycast, like an archive, a move or a snooze. */
export default async function tool() {
  return bloop.undo();
}

import { Tool } from "@raycast/api";
import * as bloop from "../lib/bloop";

export const confirmation: Tool.Confirmation<void> = async () => ({
  message: "Undo the last change made to your email from Raycast?",
});

/** Undoes the last change made to emails from Raycast, like an archive, a move or a snooze. Only works for a few seconds after it. */
export default async function tool() {
  return bloop.undo();
}

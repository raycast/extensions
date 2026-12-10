import type { Tool } from "@raycast/api";
import { api } from "../lib/meetings";
export const confirmation: Tool.Confirmation<
  Record<string, never>
> = async () => ({
  message: "Yogurt will stop the current recording and finish its notes.",
});
export default async function stopRecording() {
  return api.recording("stop");
}

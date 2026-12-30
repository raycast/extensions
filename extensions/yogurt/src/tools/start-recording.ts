import type { Tool } from "@raycast/api";
import { api } from "../lib/meetings";
type Input = {
  /** Calendar event ID from upcoming meetings, if recording for an event. */ event_id?: string;
};
export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  message:
    "Yogurt will record your microphone and call audio. Everyone in the call should know they are being recorded.",
  info: [
    { name: "Calendar event", value: input.event_id ?? "No calendar event" },
  ],
});
export default async function startRecording(input: Input) {
  return api.recording("start", input.event_id);
}

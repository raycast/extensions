import type { Tool } from "@raycast/api";
import { addFredToLiveMeeting } from "@/entities/meeting/api";
import { withFirefliesAuth } from "@/shared/auth/oauth";
import { isValidMeetingUrl } from "@/shared/lib/links";

type Input = {
  /** Full https:// URL of the Zoom, Google Meet, or Microsoft Teams meeting. */
  meetingLink: string;
  /** Optional custom meeting title. */
  title?: string;
  /** Optional maximum recording duration in minutes (15-120). */
  duration?: number;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  message: "Invite Fred (Fireflies bot) to join and record this live meeting?",
  info: [
    { name: "Meeting URL", value: input.meetingLink },
    ...(input.title ? [{ name: "Title", value: input.title }] : []),
  ],
});

async function addToLiveMeetingTool(input: Input) {
  if (!isValidMeetingUrl(input.meetingLink)) {
    throw new Error("Meeting link must be a valid https:// URL.");
  }
  return addFredToLiveMeeting({
    meetingLink: input.meetingLink,
    title: input.title,
    duration: input.duration,
  });
}

export default withFirefliesAuth(addToLiveMeetingTool);

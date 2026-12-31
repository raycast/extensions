import { Tool } from "@raycast/api";
import { withLeaf } from "../lib/ai";
import { formatEventTime } from "../lib/tool-input";

type Input = {
  /** The event's ID from Get Events. Leave empty to join the meeting Leaf Calendar's join shortcut would pick. */
  id?: string;
};

export const confirmation: Tool.Confirmation<Input> = async ({ id }) => {
  if (!id) {
    return { message: "Join the meeting Leaf Calendar would pick next?" };
  }

  const event = await withLeaf((client) => client.call("events.get", { id }));
  return {
    message: `Join ${event.title || "this meeting"}?`,
    info: [
      { name: "When", value: formatEventTime(event) },
      { name: "Link", value: event.meetingLink ?? undefined },
    ],
  };
};

/** Opens a meeting's link, so the user joins it. */
export default async function tool(input: Input) {
  return withLeaf(async (client) => {
    const { id, opened } = await client.call("meetings.join", { id: input.id });
    if (!opened) {
      throw new Error("Windows couldn't open the meeting link.");
    }

    // Joined Already, So A Missing Title Isn't A Failure
    const title = await client.call("events.get", { id }).then(
      (event) => event.title,
      () => "",
    );
    return { joined: title || "(No title)" };
  });
}

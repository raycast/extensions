import { toolEvent, withLeaf } from "../lib/ai";

type Input = {
  /** The event's ID from Get Events. */
  id: string;
};

/** One event with its description and guests. */
export default async function tool(input: Input) {
  return withLeaf(async (client) => {
    const calendars = await client.call("calendars.list");
    const event = await client.call("events.get", { id: input.id });
    return { ...toolEvent(event, calendars), description: event.description, guests: event.guests };
  });
}
